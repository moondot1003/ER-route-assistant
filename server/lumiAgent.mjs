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
  { name: 'find_equipment_candidates', description: '현재 카탈로그의 교체 가능한 장비를 한 번에 탐색합니다. 부위가 없으면 다섯 부위, 후보 등급이 없으면 영웅·전설·초월을 모두 검사합니다. 확인된 수치 증가와 손실, 검사 수와 전달 수를 반환하며 빌드는 변경하지 않습니다.',
    parameters: { type: 'OBJECT', properties: {
      slot: { type: 'STRING', description: '사용자가 부위를 지정한 경우 weapon, chest, head, arm, leg 중 하나. 미지정이면 all 또는 생략' },
      rarity: { type: 'STRING', description: '사용자가 후보 등급을 지정한 경우 epic(영웅), legendary(전설), mythic(초월) 중 하나. 미지정이면 all 또는 생략. 영웅 장비 기준은 후보 등급 지정이 아님' },
      basis: { type: 'STRING', description: 'epic은 현재 영웅 장비 5부위, current는 현재 체크된 후반 장비 적용 상태' },
      goal: { type: 'STRING', description: 'maxHp, hpRegen, defense, cooldownReduction, moveSpeed, attackPower, skillAmp, attackSpeed, criticalStrikeChance, penetrationDefense 중 하나' },
      minimum: { type: 'NUMBER', description: '공격 속도 목표값이 명시된 경우에만 사용' },
      minimumComparison: { type: 'STRING', description: '초과는 gt, 이상은 gte' },
    }, required: ['basis', 'goal'] } },
  { name: 'compare_equipment', description: '공식 장비명을 대조해 부위 하나를 후보 장비로 바꾼 전후 수치와 손실을 비교합니다. 띄어쓰기 차이는 허용합니다. 빌드는 변경하지 않습니다.',
    parameters: { type: 'OBJECT', properties: {
      slot: { type: 'STRING', description: 'weapon, chest, head, arm, leg 중 하나' },
      candidateName: { type: 'STRING', description: '비교할 장비의 한국어 이름' },
      basis: { type: 'STRING', description: 'epic은 현재 영웅 장비 5부위, current는 현재 체크된 후반 장비 적용 상태. 생략 시 current' },
    }, required: ['slot', 'candidateName'] } },
  { name: 'present_equipment_proposal', description: '장비 탐색 도구가 전달한 공식 장비 ID 하나를 대화 승인용 제안으로 제시합니다. 승인 전에는 변경하지 않습니다.',
    parameters: { type: 'OBJECT', properties: {
      itemId: { type: 'STRING', description: 'find_equipment_candidates 결과의 itemId 그대로' },
      buildTarget: { type: 'STRING', description: 'lumi는 시험 빌드, route-maker는 Route Maker. 사용자가 대상을 지정하지 않았다면 lumi' },
    }, required: ['itemId', 'buildTarget'] } },
  { name: 'set_lumi_equipment', description: '사용자가 직접 변경을 지시한 경우에만 LUMI 시험 빌드의 영웅 또는 후반 장비 한 부위를 공식 이름으로 선택합니다.',
    parameters: { type: 'OBJECT', properties: {
      slot: { type: 'STRING', description: 'weapon, chest, head, arm, leg' },
      itemName: { type: 'STRING', description: '사용자가 지정한 장비의 한국어 이름' },
      placement: { type: 'STRING', description: 'epic 또는 late. 등급으로 명확하면 생략 가능' },
    }, required: ['slot', 'itemName'] } },
  { name: 'set_lumi_level', description: '사용자가 직접 지정한 LUMI 시험 빌드의 실험체 또는 무기 숙련도 레벨을 1~20에서 설정합니다.',
    parameters: { type: 'OBJECT', properties: {
      kind: { type: 'STRING', description: 'character 또는 mastery' },
      level: { type: 'INTEGER', description: '1부터 20까지' },
    }, required: ['kind', 'level'] } },
  { name: 'set_lumi_late_enabled', description: '사용자가 직접 지시한 LUMI 시험 빌드의 후반 장비 적용 체크를 바꿉니다.',
    parameters: { type: 'OBJECT', properties: {
      slot: { type: 'STRING', description: 'weapon, chest, head, arm, leg' },
      enabled: { type: 'BOOLEAN' },
    }, required: ['slot', 'enabled'] } },
  { name: 'get_crafting_materials', description: '현재 LUMI 시험용 영웅 목표 장비의 필요한 기본 제작 재료를 계산합니다.',
    parameters: { type: 'OBJECT', properties: {} } },
  { name: 'get_route_recommendations', description: '현재 LUMI 시험용 영웅 목표 장비의 재료를 바탕으로 파밍 경로를 추천합니다.',
    parameters: { type: 'OBJECT', properties: {} } },
];

const descriptions = new Map(lumiToolDeclarations.map((entry) => [entry.name, entry.description]));
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const slots = ['weapon', 'chest', 'head', 'arm', 'leg', 'all'];
const rarities = ['epic', 'legendary', 'mythic', 'all'];
const bases = ['epic', 'current'];
const goals = ['maxHp', 'hpRegen', 'defense', 'cooldownReduction', 'moveSpeed', 'attackPower',
  'skillAmp', 'attackSpeed', 'criticalStrikeChance', 'penetrationDefense'];
const slotNames = { weapon: '무기', chest: '옷', head: '머리', arm: '팔/장식', leg: '다리' };
const rarityNames = { epic: '영웅', legendary: '전설', mythic: '초월' };
const goalNames = { maxHp: '최대 체력', hpRegen: '체력 재생', defense: '방어력',
  cooldownReduction: '쿨타임 감소', moveSpeed: '이동 속도', attackPower: '공격력',
  skillAmp: '스킬 증폭', attackSpeed: '공격 속도', criticalStrikeChance: '치명타 확률',
  penetrationDefense: '방어력 관통' };
const mutationNames = new Set(['set_lumi_equipment', 'set_lumi_level', 'set_lumi_late_enabled']);
const directChangeRequested = (message) => !/(추천|비교|어떨|어때|하면|할까|바꿀까)/u.test(message) &&
  /(바꿔\s*줘|변경해\s*줘|설정해\s*줘|해\s*줘|올려\s*줘|내려\s*줘|맞춰\s*줘|적용해\s*줘|켜\s*줘|꺼\s*줘|체크해\s*줘|해제해\s*줘)/u.test(message);
const compact = (value) => value.normalize('NFKC').replace(/\s+/gu, '').toLocaleLowerCase('ko-KR');
function authorizeMutationCall(session, call) {
  if (!session.allowMutation) return false;
  const message = compact(session.userMessage);
  const requestedSet = /세트(\d+)/u.exec(message);
  if (requestedSet && Number(requestedSet[1]) !== session.lateTrialSetNumber) return false;
  const slotMentioned = (slot) => slot === 'arm' ? /(팔|장식)/u.test(message)
    : message.includes(compact(slotNames[slot]));
  if (call.name === 'set_lumi_equipment')
    return message.includes(compact(call.args.itemName)) && slotMentioned(call.args.slot);
  if (call.name === 'set_lumi_level')
    return (call.args.kind === 'character' ? message.includes('실험체') : message.includes('숙련도')) &&
      Number(message.match(/\d+/gu)?.at(-1)) === call.args.level;
  if (call.name === 'set_lumi_late_enabled')
    return message.includes('후반') && slotMentioned(call.args.slot) &&
      (call.args.enabled ? /(적용|켜|체크)/u.test(message) && !/(해제|꺼|끄)/u.test(message)
        : /(해제|꺼|끄)/u.test(message));
  return true;
}

export class LumiError extends Error {
  constructor(kind, status = 400) { super(kind); this.kind = kind; this.status = status; }
}

function validateToolCall(call) {
  if (!object(call) || !descriptions.has(call.name) || !object(call.args)) throw new LumiError('invalid-tool-call', 502);
  const keys = Object.keys(call.args);
  if (call.name === 'find_equipment_candidates') {
    if (!keys.every((key) => ['slot', 'rarity', 'basis', 'goal', 'minimum', 'minimumComparison'].includes(key)) ||
      !['basis', 'goal'].every((key) => keys.includes(key)) ||
      (call.args.slot !== undefined && !slots.includes(call.args.slot)) ||
      (call.args.rarity !== undefined && !rarities.includes(call.args.rarity)) ||
      !bases.includes(call.args.basis) || !goals.includes(call.args.goal) ||
      ((call.args.minimum === undefined) !== (call.args.minimumComparison === undefined)) ||
      (call.args.minimum !== undefined && (call.args.goal !== 'attackSpeed' ||
        !Number.isFinite(call.args.minimum) || call.args.minimum < 0 || call.args.minimum > 10 ||
        !['gt', 'gte'].includes(call.args.minimumComparison))))
      throw new LumiError('invalid-tool-arguments', 502);
  } else if (call.name === 'compare_equipment') {
    if (!keys.every((key) => ['slot', 'candidateName', 'basis'].includes(key)) ||
      !['slot', 'candidateName'].every((key) => keys.includes(key)) ||
      call.args.slot === 'all' || !slots.includes(call.args.slot) || !text(call.args.candidateName, 100) ||
      (call.args.basis !== undefined && !bases.includes(call.args.basis))) throw new LumiError('invalid-tool-arguments', 502);
  } else if (call.name === 'present_equipment_proposal') {
    if (keys.length !== 2 || !keys.includes('itemId') || !keys.includes('buildTarget') ||
      typeof call.args.itemId !== 'string' || !/^official:item:\d+$/.test(call.args.itemId) ||
      !['lumi', 'route-maker'].includes(call.args.buildTarget))
      throw new LumiError('invalid-tool-arguments', 502);
  } else if (call.name === 'set_lumi_equipment') {
    if (!keys.every((key) => ['slot', 'itemName', 'placement'].includes(key)) ||
      !['slot', 'itemName'].every((key) => keys.includes(key)) ||
      !slots.includes(call.args.slot) || call.args.slot === 'all' || !text(call.args.itemName, 100) ||
      (call.args.placement !== undefined && !['epic', 'late'].includes(call.args.placement)))
      throw new LumiError('invalid-tool-arguments', 502);
  } else if (call.name === 'set_lumi_level') {
    if (keys.length !== 2 || !keys.includes('kind') || !keys.includes('level') ||
      !['character', 'mastery'].includes(call.args.kind) || !Number.isInteger(call.args.level) ||
      call.args.level < 1 || call.args.level > 20) throw new LumiError('invalid-tool-arguments', 502);
  } else if (call.name === 'set_lumi_late_enabled') {
    if (keys.length !== 2 || !keys.includes('slot') || !keys.includes('enabled') ||
      !slots.includes(call.args.slot) || call.args.slot === 'all' || typeof call.args.enabled !== 'boolean')
      throw new LumiError('invalid-tool-arguments', 502);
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

const logGeminiFailure = (stage, http, kind, requestBytes) => {
  console.warn('LUMI Gemini request failed', { stage, http, kind, requestBytes });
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
  const requestBody = JSON.stringify({
    systemInstruction: { parts: [{ text: instructions }] },
    contents, tools: [{ functionDeclarations: lumiToolDeclarations }],
    generationConfig: { maxOutputTokens: 700, temperature: 0.3 },
  });
  const requestBytes = Buffer.byteLength(requestBody);
  let response;
  try {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: requestBody, signal: AbortSignal.timeout(25000),
    });
  } catch (error) {
    const kind = error?.name === 'TimeoutError' ? 'gemini-timeout' : 'gemini-network-error';
    logGeminiFailure(stage, null, kind, requestBytes);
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
    logGeminiFailure(stage, response.status, kind, requestBytes);
    throw new LumiError(kind, response.status === 429 || response.status >= 500 ? 503 : 502);
  }
  let body;
  try { body = await response.json(); } catch {
    logGeminiFailure(stage, response.status, 'invalid-gemini-response', requestBytes);
    throw new LumiError('invalid-gemini-response', 502);
  }
  return body?.candidates?.[0]?.content;
}

function contextIds(context) {
  try {
    const parsed = JSON.parse(context);
    if (object(parsed) && /^official:character:\d+$/.test(parsed.characterId) && text(parsed.weaponTypeId, 40))
      return { characterId: parsed.characterId, weaponTypeId: parsed.weaponTypeId };
  } catch { /* A chat can work without a structured build; it cannot create a proposal. */ }
  return null;
}

function trialSetNumber(context) {
  try {
    const value = JSON.parse(context).lateTrialSetNumber;
    return Number.isInteger(value) && value >= 1 && value <= 5 ? value : 1;
  } catch { return 1; }
}

function rememberSearchCandidates(session, call, result) {
  if (call.name !== 'find_equipment_candidates' || result.source !== 'official-api' ||
    result.basis !== call.args.basis || result.goal !== call.args.goal ||
    !Array.isArray(result.candidates) || result.candidates.length > 8 ||
    !Array.isArray(result.searchedSlots) || !result.searchedSlots.every((slot) =>
      Object.values(slotNames).includes(slot)) ||
    !Array.isArray(result.searchedRarities) || !result.searchedRarities.every((rarity) =>
      Object.values(rarityNames).includes(rarity)) ||
    !Number.isInteger(result.compatibleCandidatesChecked) ||
    !Number.isInteger(result.returnedCount) || result.returnedCount !== result.candidates.length) return;
  if (object(result.condition) && ['>', '≥'].includes(result.condition.operator) &&
    Number.isFinite(result.condition.value) && Number.isInteger(result.condition.matchedCount)) {
    session.thresholdResult = { goalName: goalNames[result.goal], operator: result.condition.operator,
      value: result.condition.value, matchedCount: result.condition.matchedCount,
      candidates: result.candidates.map((candidate) => ({ name: candidate.name, after: candidate.after })) };
  }
  for (const candidate of result.candidates) {
    if (!object(candidate) || !/^official:item:\d+$/.test(candidate.itemId) ||
      !text(candidate.name, 100) || !Object.hasOwn(slotNames, candidate.slot) ||
      !Object.hasOwn(rarityNames, candidate.rarity) || !text(candidate.before, 60) ||
      !text(candidate.after, 60) ||
      (candidate.currentItemId !== null && !/^official:item:\d+$/.test(candidate.currentItemId)) ||
      !Array.isArray(candidate.losses) || candidate.losses.length > 3 ||
      !candidate.losses.every((loss) => text(loss, 120))) continue;
    session.candidates.set(candidate.itemId, {
      itemId: candidate.itemId, name: candidate.name, slot: candidate.slot, rarity: candidate.rarity,
      basis: result.basis, goal: result.goal, before: candidate.before, after: candidate.after,
      currentItemId: candidate.currentItemId, currentName: text(candidate.currentName, 100) ? candidate.currentName : null,
      losses: candidate.losses, checkedCount: result.compatibleCandidatesChecked,
      ...(object(candidate.additionalAttackSpeed) &&
        text(candidate.additionalAttackSpeed.before, 40) && text(candidate.additionalAttackSpeed.after, 40)
        ? { additionalAttackSpeed: candidate.additionalAttackSpeed } : {}),
      returnedCount: result.returnedCount, searchedSlots: result.searchedSlots,
      searchedRarities: result.searchedRarities,
      condition: object(result.condition) && ['>', '≥'].includes(result.condition.operator) &&
        Number.isFinite(result.condition.value) && Number.isInteger(result.condition.matchedCount)
        ? result.condition : null,
    });
  }
}

function presentProposal(session, call) {
  const candidate = session.candidates.get(call.args.itemId);
  if (!candidate || !session.contextIds) throw new LumiError('invalid-equipment-proposal', 502);
  const { searchedSlots: _searchedSlots, searchedRarities: _searchedRarities, condition, ...proposalCandidate } = candidate;
  const proposal = { ...proposalCandidate, ...session.contextIds, buildTarget: call.args.buildTarget,
    slotName: slotNames[candidate.slot], rarityName: rarityNames[candidate.rarity],
    goalName: goalNames[candidate.goal], target: candidate.rarity === 'epic' ? 'epic' : 'late' };
  const stage = proposal.target === 'epic' ? '영웅 단계 교체안' : '전설·초월 후반 업그레이드안';
  const losses = candidate.losses.length ? `대신 ${candidate.losses.join(', ')} 손실이 있어요. `
    : '확인된 주요 능력치 손실은 없어요. ';
  const goalChange = proposal.goal === 'attackSpeed' && proposal.additionalAttackSpeed
    ? `추가 공속 ${proposal.additionalAttackSpeed.before} → ${proposal.additionalAttackSpeed.after}, ` +
      `최종 공속 ${proposal.before} → ${proposal.after}`
    : `${proposal.goalName} ${proposal.before} → ${proposal.after}`;
  const answer = `${stage}으로 ${proposal.slotName}의 ${proposal.currentName ?? '현재 장비'} 대신 ` +
    `${proposal.name}(${proposal.rarityName}) 선택을 추천드려요. ` +
    `${goalChange}로 바뀌어요. ${losses}` +
    (condition ? `${proposal.goalName} ${condition.operator} ${condition.value} 조건에 맞는 후보는 ${condition.matchedCount}개예요. ` : '') +
    `${call.args.buildTarget === 'lumi' ? 'LUMI 시험 빌드' : 'Route Maker'}의 ` +
    `${proposal.target === 'epic' ? '영웅 목표 장비' : '후반 장비 세트 1'}에 이렇게 바꿀까요?`;
  return { answer, proposal };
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
      if (calls.some((call) => mutationNames.has(call.name) && !authorizeMutationCall(session, call)))
        throw new LumiError('mutation-not-authorized', 400);
      if (calls.some((call) => call.name === 'present_equipment_proposal')) {
        if (calls.length !== 1) throw new LumiError('invalid-equipment-proposal', 502);
        console.info('LUMI tool execution', { stage: 'selected', sequence: session.callCount + 1,
          tool: 'present_equipment_proposal' });
        const answer = presentProposal(session, calls[0]);
        console.info('LUMI tool execution', { stage: 'result', sequence: session.callCount + 1,
          tool: 'present_equipment_proposal', success: true });
        sessions.delete(session.id);
        return answer;
      }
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
    if (session.thresholdResult) {
      const { goalName, operator, value, matchedCount, candidates } = session.thresholdResult;
      const examples = candidates.map((candidate) => `${candidate.name} ${candidate.after}`).join(', ');
      return { answer: `${goalName} ${operator} ${value} 조건을 충족한 후보는 ${matchedCount}개예요. ` +
        (examples ? `전달받은 후보 ${candidates.length}개: ${examples}. ` : '전달받은 후보는 없어요. ') +
        '표시한 후보만 확인했어요. 비교할 장비가 있으면 말씀해 주세요.' };
    }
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
        allowMutation: directChangeRequested(input.message), userMessage: input.message,
        lateTrialSetNumber: trialSetNumber(input.context),
        candidates: new Map(), thresholdResult: null, contextIds: contextIds(input.context),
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
        rememberSearchCandidates(session, session.pending[index], result.result);
        console.info('LUMI tool execution', { stage: 'result',
          sequence: session.callCount - session.pending.length + index + 1,
          tool: result.name, success: result.result.success !== false && !Object.hasOwn(result.result, 'error') });
        return { functionResponse: { name: result.name, response: result.result,
          ...(id === undefined ? {} : { id }) } };
      });
      const failed = raw.results.find((result) => result.result?.success === false);
      if (failed) {
        sessions.delete(session.id);
        return { answer: text(failed.result.reason, 200) ? failed.result.reason : '변경을 완료하지 못했어요. 빌드는 그대로예요.' };
      }
      session.contents.push({ role: 'user', parts });
      session.pending = [];
      try { return await advance(session); } catch (error) { sessions.delete(session.id); throw error; }
    },
  };
}
