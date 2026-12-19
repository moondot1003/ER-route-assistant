import type { GameData } from '../domain/models';
import type { SelectionState } from '../domain/selectionState';
import type { LumiDraft } from '../domain/lumiBuild';
import { applyLumiProposal, applyProposalToLumiDraft, type LumiProposal } from './proposal';

export interface PendingLumiProposal {
  proposal: LumiProposal;
  routeSnapshot: SelectionState;
  draftSnapshot: LumiDraft;
}
export type ApprovalResult = { handled: false } | {
  handled: true;
  answer: string;
  pending: PendingLumiProposal | null;
  draft?: LumiDraft;
  routeSelection?: SelectionState;
};

export function resolveLumiApproval(message: string, pending: PendingLumiProposal | null,
  data: GameData, routeSelection: SelectionState, draft: LumiDraft): ApprovalResult {
  const normalized = message.trim().replace(/[,，.!?。！]+/gu, ' ').replace(/\s+/gu, ' ').trim();
  const yes = /^(?:(?:응|네|예|좋아|그래)(?: (?:부탁해|부탁해요|그렇게 해줘|그걸로 해줘|바꿔줘|적용해줘|해주세요))?|그걸로 해줘|그렇게 해줘|적용해줘|승인해줘)$/u.test(normalized);
  const no = /^(?:아니|아니요|취소|안 할래|안할래|괜찮아|그만|아니 괜찮아|아니 안 할래)$/u.test(normalized);
  if (!yes && !no) {
    if (pending && /^(응|네|예|좋아|그래|그걸로|적용)/u.test(normalized))
      return { handled: true, answer: `직전 제안은 ${pending.proposal.buildTarget === 'lumi' ? 'LUMI 시험 빌드' : 'Route Maker'}의 ${pending.proposal.slotName} 장비를 ${pending.proposal.name}로 바꾸는 한 건이에요. 조건이나 장비를 바꾸고 싶으시면 구체적으로 알려주세요.`, pending };
    return { handled: false };
  }
  if (no) return { handled: true, answer: pending ? '제안을 취소했어요. 빌드는 그대로예요.' : '보류 중인 제안이 없어요. 빌드는 그대로예요.', pending: null };
  if (!pending) return { handled: true, answer: '지금 승인할 장비 제안이 없어요. 먼저 비교하거나 추천받아 주세요.', pending: null };
  const { proposal } = pending;
  if (proposal.buildTarget === 'route-maker') {
    const result = applyLumiProposal(data, routeSelection, pending.routeSnapshot, proposal);
    if (!result.ok) return { handled: true, answer: `${result.reason} 빌드는 변경하지 않았어요.`, pending: null };
    return { handled: true, answer: `확인했어요. Route Maker ${result.targetName}의 ${proposal.slotName} 장비에 ${proposal.name} 선택을 적용했어요. LUMI 시험 빌드는 그대로예요.`,
      pending: null, routeSelection: result.selection };
  }
  if (proposal.buildTarget === 'lumi') {
    const result = applyProposalToLumiDraft(data, draft, pending.draftSnapshot, proposal);
    if (!result.ok) return { handled: true, answer: `${result.reason} 빌드는 변경하지 않았어요.`, pending: null };
    return { handled: true, answer: `확인했어요. ${result.targetName}의 ${proposal.slotName} 장비에 ${proposal.name} 선택을 적용했어요. Route Maker는 그대로예요.`,
      pending: null, draft: result.draft };
  }
  return { handled: true, answer: '제안의 적용 대상을 확인할 수 없어 변경하지 않았어요.', pending: null };
}
