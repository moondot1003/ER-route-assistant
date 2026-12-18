import type { GameData } from '../domain/models';
import type { LumiDraft } from '../domain/lumiBuild';
import { buildLumiContext, executeLumiTool, type LumiToolCall, type LumiToolResult } from './tools';

export interface LumiMessage { role: 'user' | 'model'; text: string }
interface ChatStep { answer?: string; requestId?: string; calls?: LumiToolCall[]; error?: string }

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
};

export async function sendLumiMessage(message: string, history: LumiMessage[], data: GameData,
  draft: LumiDraft,
  fetchImpl: typeof fetch = fetch): Promise<string> {
  const post = async (body: Record<string, unknown>): Promise<ChatStep> => {
    const response = await fetchImpl('/api/lumi/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body) });
    const parsed = await response.json() as ChatStep;
    if (!response.ok) throw Error(errorLabels[parsed.error ?? ''] ?? '루미 응답을 받지 못했습니다.');
    return parsed;
  };
  let step = await post({ message, context: buildLumiContext(data, draft), history: history.slice(-12) });
  for (let round = 0; round < 4; round += 1) {
    if (typeof step.answer === 'string') return step.answer;
    if (!step.requestId || !Array.isArray(step.calls) || !step.calls.length) break;
    const results: LumiToolResult[] = step.calls.map((call) => {
      try { return executeLumiTool(call, data, draft); }
      catch (error) { return { name: call.name, result: { error: error instanceof Error ? error.message : '계산 실패' } }; }
    });
    step = await post({ requestId: step.requestId, results });
  }
  throw Error('루미 응답이 완료되지 않았습니다.');
}
