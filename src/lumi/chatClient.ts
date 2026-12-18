import type { GameData } from '../domain/models';
import type { LumiDraft } from '../domain/lumiBuild';
import { buildLumiContext, executeLumiTool, type LumiToolCall, type LumiToolResult } from './tools';
import type { LumiProposal } from './proposal';
import { executeLumiMutation, type LumiMutationCall } from './mutations';

export interface LumiMessage { role: 'user' | 'model'; text: string }
export interface LumiChatAnswer { answer: string; proposal?: LumiProposal; draft?: LumiDraft }
interface ChatStep { answer?: string; proposal?: LumiProposal; requestId?: string;
  calls?: (LumiToolCall | LumiMutationCall)[]; error?: string }

const errorLabels: Record<string, string> = {
  'gemini-key-missing': 'Gemini API 키가 서버에 설정되지 않았습니다.',
  'gemini-auth-rejected': 'Gemini 인증 또는 무료 API 사용 요청이 거절되었습니다.',
  'gemini-invalid-request': 'Gemini 요청 형식이 올바르지 않습니다.',
  'gemini-thought-signature': 'Gemini 함수 호출 연결 정보가 유효하지 않습니다.',
  'gemini-rate-limited': 'Gemini 호출 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.',
  'gemini-model-unavailable': '설정한 Gemini 모델을 사용할 수 없습니다.',
  'gemini-service-unavailable': 'Gemini 서비스가 현재 응답하지 않습니다. 잠시 후 다시 시도해 주세요.',
  'gemini-timeout': 'Gemini 응답 시간이 초과되었습니다.',
  'gemini-network-error': 'Gemini 서버와 연결하지 못했습니다.',
  'gemini-unavailable': 'Gemini 서버에 연결할 수 없습니다.',
  'tool-limit-reached': '도구 호출 한도에 도달했습니다. 질문을 나눠 주세요.',
  'invalid-tool-call': '모델이 지원하지 않는 도구를 요청했습니다.',
  'invalid-tool-arguments': '모델의 도구 입력이 올바르지 않습니다.',
  'mutation-not-authorized': '직접 변경 요청이 아닌 질문에서는 빌드를 변경할 수 없습니다.',
};

export async function sendLumiMessage(message: string, history: LumiMessage[], data: GameData,
  draft: LumiDraft,
  fetchImpl: typeof fetch = fetch): Promise<LumiChatAnswer> {
  const post = async (body: Record<string, unknown>): Promise<ChatStep> => {
    const response = await fetchImpl('/api/lumi/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body) });
    const parsed = await response.json() as ChatStep;
    if (!response.ok) throw Error(errorLabels[parsed.error ?? ''] ?? '루미 응답을 받지 못했습니다.');
    return parsed;
  };
  let workingDraft = draft;
  let changed = false;
  let step = await post({ message, context: buildLumiContext(data, draft), history: history.slice(-12) });
  for (let round = 0; round < 4; round += 1) {
    if (typeof step.answer === 'string') return { answer: step.answer,
      ...(step.proposal ? { proposal: step.proposal } : {}), ...(changed ? { draft: workingDraft } : {}) };
    if (!step.requestId || !Array.isArray(step.calls) || !step.calls.length) break;
    const results: LumiToolResult[] = [];
    let failed = false;
    for (const call of step.calls) {
      try {
        if (failed) { results.push({ name: call.name as LumiToolResult['name'],
          result: { success: false, reason: '같은 요청의 앞선 변경이 실패해 실행하지 않았어요.' } }); continue; }
        if (['set_lumi_equipment', 'set_lumi_level', 'set_lumi_late_enabled'].includes(call.name)) {
          const outcome = executeLumiMutation(call as LumiMutationCall, data, workingDraft);
          if (outcome.result.success !== true) failed = true;
          workingDraft = outcome.draft;
          if (!failed) changed = true;
          results.push({ name: call.name as LumiToolResult['name'], result: outcome.result });
        } else results.push(executeLumiTool(call as LumiToolCall, data, workingDraft));
      } catch (error) {
        failed = true;
        results.push({ name: call.name as LumiToolResult['name'],
          result: { success: false, reason: error instanceof Error ? error.message : '계산하지 못했어요.' } });
      }
    }
    step = await post({ requestId: step.requestId, results });
    if (failed) { workingDraft = draft; changed = false; }
  }
  throw Error('루미 응답이 완료되지 않았습니다.');
}
