import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const MAX_CALLS = 4;
const MAX_MODEL_STEPS = 5;
const SESSION_TTL_MS = 2 * 60 * 1000;
const MAX_SESSIONS = 20;

export const lumiToolDeclarations = [
  { name: 'get_build_stats', description: '현재 LUMI 시험 빌드의 확인된 능력치와 기준 빌드 대비 차이를 조회합니다.',
    parameters: { type: 'OBJECT', properties: {} } },
  { name: 'find_equipment_candidates', description: '현재 공식 카탈로그에서 부위·등급·목표 능력치에 맞는 장비를 모두 검사하고, 실제 수치가 증가한 후보와 검사 범위를 조회합니다. 장비 이름을 사용자에게 요구하기 전에 사용하세요. 빌드는 변경하지 않습니다.',
    parameters: { type: 'OBJECT', properties: {
      slot: { type: 'STRING', description: 'weapon, chest, head, arm, leg 중 하나' },
      rarity: { type: 'STRING', description: 'epic(영웅), legendary(전설), mythic(초월) 중 하나' },
      basis: { type: 'STRING', description: 'epic은 현재 영웅 장비 5부위, current는 현재 체크된 후반 장비 적용 상태' },
      goal: { type: 'STRING', description: 'maxHp, hpRegen, defense, cooldownReduction, moveSpeed, attackPower, skillAmp, attackSpeed, criticalStrikeChance, penetrationDefense 중 하나' },
    }, required: ['slot', 'rarity', 'basis', 'goal'] } },
  { name: 'compare_equipment', description: '공식 장비명을 대조해 부위 하나를 후보 장비로 바꾼 전후 수치와 손실을 비교합니다. 띄어쓰기 차이는 허용합니다. 빌드는 변경하지 않습니다.',
    parameters: { type: 'OBJECT', properties: {
      slot: { type: 'STRING', description: 'weapon, chest, head, arm, leg 중 하나' },
      candidateName: { type: 'STRING', description: '비교할 장비의 한국어 이름' },
      basis: { type: 'STRING', description: 'epic은 현재 영웅 장비 5부위, current는 현재 체크된 후반 장비 적용 상태. 생략 시 current' },
    }, required: ['slot', 'candidateName'] } },
  { name: 'get_crafting_materials', description: '현재 LUMI 시험용 영웅 목표 장비의 필요한 기본 제작 재료를 계산합니다.',
    parameters: { type: 'OBJECT', properties: {} } },
  { name: 'get_route_recommendations', description: '현재 LUMI 시험용 영웅 목표 장비의 재료를 바탕으로 파밍 경로를 추천합니다.',
    parameters: { type: 'OBJECT', properties: {} } },
];

const descriptions = new Map(lumiToolDeclarations.map((entry) => [entry.name, entry.description]));
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const slots = ['weapon', 'chest', 'head', 'arm', 'leg'];
const rarities = ['epic', 'legendary', 'mythic'];
const bases = ['epic', 'current'];
const goals = ['maxHp', 'hpRegen', 'defense', 'cooldownReduction', 'moveSpeed', 'attackPower',
  'skillAmp', 'attackSpeed', 'criticalStrikeChance', 'penetrationDefense'];

export class LumiError extends Error {
  constructor(kind, status = 400) { super(kind); this.kind = kind; this.status = status; }
}

function validateToolCall(call) {
  if (!object(call) || !descriptions.has(call.name) || !object(call.args)) throw new LumiError('invalid-tool-call', 502);
  const keys = Object.keys(call.args);
  if (call.name === 'find_equipment_candidates') {
    if (keys.length !== 4 || !['slot', 'rarity', 'basis', 'goal'].every((key) => keys.includes(key)) ||
      !slots.includes(call.args.slot) || !rarities.includes(call.args.rarity) ||
      !bases.includes(call.args.basis) || !goals.includes(call.args.goal))
      throw new LumiError('invalid-tool-arguments', 502);
  } else if (call.name === 'compare_equipment') {
    if (!keys.every((key) => ['slot', 'candidateName', 'basis'].includes(key)) ||
      !['slot', 'candidateName'].every((key) => keys.includes(key)) ||
      !slots.includes(call.args.slot) || !text(call.args.candidateName, 100) ||
      (call.args.basis !== undefined && !bases.includes(call.args.basis))) throw new LumiError('invalid-tool-arguments', 502);
  } else if (keys.length !== 0) throw new LumiError('invalid-tool-arguments', 502);
  if (call.id !== undefined && !text(call.id, 128)) throw new LumiError('invalid-tool-call', 502);
  return { name: call.name, args: call.args, reason: descriptions.get(call.name),
    ...(call.id === undefined ? {} : { id: call.id }) };
}

function validateStart(input) {
  if (!object(input) || !text(input.message, 1000) || !text(input.context, 1200) ||
    !Array.isArray(input.history) || input.history.length > 12 ||
    !input.history.every((entry) => object(entry) && ['user', 'model'].includes(entry.role) && text(entry.text, 1000)))
    throw new LumiError('invalid-chat-request');
  return input;
}

const logGeminiFailure = (stage, http, kind) => {
  console.warn('LUMI Gemini request failed', { stage, http, kind });
};

async function loadLumiInstructions() {
  try {
    const instructions = await readFile(new URL('./LUMI_INSTRUCTIONS.md', import.meta.url), 'utf8');
    if (!text(instructions, 10000)) throw new Error('empty');
    return instructions;
  } catch {
    console.warn('LUMI instruction load failed', { stage: 'system-instruction', http: null,
      kind: 'lumi-instructions-unavailable' });
    throw new LumiError('lumi-instructions-unavailable', 500);
  }
}

export async function callGemini(contents, key, stage = 'initial') {
  const instructions = await loadLumiInstructions();
  let response;
  try {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents, tools: [{ functionDeclarations: lumiToolDeclarations }],
        generationConfig: { maxOutputTokens: 700, temperature: 0.3 },
      }), signal: AbortSignal.timeout(25000),
    });
  } catch (error) {
    const kind = error?.name === 'TimeoutError' ? 'gemini-timeout' : 'gemini-network-error';
    logGeminiFailure(stage, null, kind);
    throw new LumiError(kind, 502);
  }
  if (!response.ok) {
    let body;
    try { body = await response.json(); } catch { /* HTTP status is sufficient for safe classification. */ }
    const kind = response.status === 400
      ? /thought.signature/i.test(body?.error?.message ?? '') ? 'gemini-thought-signature' : 'gemini-invalid-request'
      : response.status === 401 || response.status === 403 ? 'gemini-auth-rejected'
        : response.status === 429 ? 'gemini-rate-limited'
          : response.status === 404 ? 'gemini-model-unavailable'
            : response.status >= 500 ? 'gemini-service-unavailable' : 'gemini-unavailable';
    logGeminiFailure(stage, response.status, kind);
    throw new LumiError(kind, response.status === 429 || response.status >= 500 ? 503 : 502);
  }
  let body;
  try { body = await response.json(); } catch {
    logGeminiFailure(stage, response.status, 'invalid-gemini-response');
    throw new LumiError('invalid-gemini-response', 502);
  }
  return body?.candidates?.[0]?.content;
}

export function createLumiAgent({ modelCall = callGemini, keyProvider = () => process.env.GEMINI_API_KEY } = {}) {
  const sessions = new Map();
  function purge() {
    for (const [id, session] of sessions) if (Date.now() - session.createdAt > SESSION_TTL_MS) sessions.delete(id);
  }
  async function advance(session) {
    if (++session.steps > MAX_MODEL_STEPS) throw new LumiError('tool-limit-reached', 502);
    const content = await modelCall(session.contents, session.key,
      session.steps === 1 ? 'initial' : 'after-tool');
    if (!object(content) || content.role !== 'model' || !Array.isArray(content.parts) ||
      content.parts.length === 0 || JSON.stringify(content).length > 20000) throw new LumiError('invalid-gemini-response', 502);
    const calls = content.parts.filter((part) => part?.functionCall !== undefined)
      .map((part) => validateToolCall(part.functionCall));
    if (calls.length) {
      if (session.callCount + calls.length > MAX_CALLS) throw new LumiError('tool-limit-reached', 502);
      calls.forEach((call, index) => console.info('LUMI tool execution', {
        stage: 'selected', sequence: session.callCount + index + 1, tool: call.name }));
      session.callCount += calls.length;
      session.contents.push(content);
      session.pending = calls;
      return { requestId: session.id, calls };
    }
    const answer = content.parts.filter((part) => typeof part?.text === 'string').map((part) => part.text).join('\n').trim();
    if (!text(answer, 4000)) throw new LumiError('invalid-gemini-response', 502);
    sessions.delete(session.id);
    return { answer };
  }
  return {
    async start(raw) {
      purge();
      if (sessions.size >= MAX_SESSIONS) throw new LumiError('chat-busy', 503);
      const input = validateStart(raw);
      const key = keyProvider();
      if (!text(key, 500)) throw new LumiError('gemini-key-missing', 503);
      const session = { id: randomUUID(), key, createdAt: Date.now(), steps: 0, callCount: 0, pending: [],
        contents: [...input.history.map((entry) => ({ role: entry.role, parts: [{ text: entry.text }] })),
          { role: 'user', parts: [{ text: `현재 독립 빌드: ${input.context}\n질문: ${input.message}` }] }] };
      sessions.set(session.id, session);
      try { return await advance(session); } catch (error) { sessions.delete(session.id); throw error; }
    },
    async continue(raw) {
      purge();
      const session = sessions.get(raw?.requestId);
      if (!session || session.pending.length === 0 || !Array.isArray(raw.results) || raw.results.length !== session.pending.length)
        throw new LumiError('invalid-tool-results');
      const parts = raw.results.map((result, index) => {
        if (!object(result) || result.name !== session.pending[index].name || !object(result.result) ||
          JSON.stringify(result.result).length > 4000) throw new LumiError('invalid-tool-results');
        const id = session.pending[index].id;
        console.info('LUMI tool execution', { stage: 'result',
          sequence: session.callCount - session.pending.length + index + 1,
          tool: result.name, success: !Object.hasOwn(result.result, 'error') });
        return { functionResponse: { name: result.name, response: result.result,
          ...(id === undefined ? {} : { id }) } };
      });
      session.contents.push({ role: 'user', parts });
      session.pending = [];
      try { return await advance(session); } catch (error) { sessions.delete(session.id); throw error; }
    },
  };
}
