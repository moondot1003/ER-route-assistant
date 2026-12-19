import { selectLateEquipment } from '../domain/buildSelections';
import { selectEpicEquipment } from '../domain/equipmentSelection';
import type { EquipmentSlot, GameData, Rarity } from '../domain/models';
import type { SelectionState } from '../domain/selectionState';
import type { WeaponTypeId } from '../domain/weaponTypes';
import { selectLumiEquipment, selectLumiLateEquipment, type LumiDraft } from '../domain/lumiBuild';

export interface LumiProposal {
  itemId: string;
  name: string;
  slot: EquipmentSlot;
  slotName: string;
  rarity: Extract<Rarity, 'epic' | 'legendary' | 'mythic'>;
  rarityName: string;
  basis: 'epic' | 'current';
  goal: string;
  goalName: string;
  before: string;
  after: string;
  additionalAttackSpeed?: { before: string; after: string };
  losses: string[];
  currentItemId: string | null;
  currentName: string | null;
  checkedCount: number;
  returnedCount: number;
  characterId: string;
  weaponTypeId: WeaponTypeId;
  target: 'epic' | 'late';
  buildTarget: 'lumi' | 'route-maker';
}

export type ProposalApplication = { ok: true; selection: SelectionState; targetName: string } |
  { ok: false; reason: string };

/** Rechecks the proposal against both the original Route Maker snapshot and its current build. */
export function applyLumiProposal(data: GameData, current: SelectionState,
  atProposal: SelectionState, proposal: LumiProposal): ProposalApplication {
  if (proposal.buildTarget !== 'route-maker' || data.metadata.source !== 'official-api' ||
    !/^official:item:\d+$/.test(proposal.itemId))
    return { ok: false, reason: '공식 장비 ID를 확인할 수 없어 적용할 수 없습니다.' };
  if (proposal.basis !== 'epic')
    return { ok: false, reason: 'Route Maker는 현재 후반 장비 적용 상태가 없습니다. 영웅 장비 기준으로 다시 비교해 주세요.' };
  if (current.characterId !== atProposal.characterId || current.weaponTypeId !== atProposal.weaponTypeId ||
    current.characterId !== proposal.characterId || current.weaponTypeId !== proposal.weaponTypeId)
    return { ok: false, reason: '실험체나 무기가 바뀌었습니다. 현재 빌드로 다시 비교해 주세요.' };
  const slot = proposal.slot;
  if (!['weapon', 'chest', 'head', 'arm', 'leg'].includes(slot))
    return { ok: false, reason: '적용할 장비 부위를 확인할 수 없습니다.' };
  const item = data.equipment.find((entry) => entry.id === proposal.itemId);
  if (!item || item.name !== proposal.name || item.slot !== slot || item.rarity !== proposal.rarity ||
    (item.usage?.ownerCharacterId && item.usage.ownerCharacterId !== current.characterId) ||
    (slot === 'weapon' && item.weaponTypeId !== current.weaponTypeId))
    return { ok: false, reason: '현재 실험체·무기에 호환되는 장비가 아닙니다.' };
  if (current.equipment[slot] !== atProposal.equipment[slot] ||
    current.lateEquipment[0]?.[slot] !== atProposal.lateEquipment[0]?.[slot])
    return { ok: false, reason: '해당 부위 장비가 바뀌었습니다. 현재 빌드로 다시 비교해 주세요.' };
  const expectedBaseline = proposal.basis === 'epic' ? atProposal.equipment[slot]
    : atProposal.lateEquipment[0]?.[slot] ?? atProposal.equipment[slot];
  if (proposal.currentItemId !== expectedBaseline)
    return { ok: false, reason: '루미의 비교 기준과 Route Maker 장비가 다릅니다. 빌드를 다시 가져와 비교해 주세요.' };
  const locked = data.equipment.find((entry) => entry.id === current.equipment[slot])?.usage;
  if (proposal.target === 'epic' && proposal.rarity === 'epic') {
    const next = selectEpicEquipment(current.equipment, slot, item.id,
      current.weaponTypeId, data.equipment, current.characterId);
    if (next[slot] !== item.id || next[slot] === current.equipment[slot])
      return { ok: false, reason: '이 장비는 현재 영웅 장비 칸에 적용할 수 없습니다.' };
    return { ok: true, selection: { ...current, equipment: next }, targetName: '영웅 목표 장비' };
  }
  if (proposal.target === 'late' && ['legendary', 'mythic'].includes(proposal.rarity) &&
    !locked?.lockedSlot && current.lateEquipment[0]) {
    const next = selectLateEquipment(current.lateEquipment, 0, slot, item.id,
      data.equipment, current.weaponTypeId, current.characterId);
    if (next[0][slot] !== item.id || next[0][slot] === current.lateEquipment[0][slot])
      return { ok: false, reason: '이 장비는 후반 장비 세트 1에 적용할 수 없습니다.' };
    return { ok: true, selection: { ...current, lateEquipment: next }, targetName: '후반 장비 세트 1' };
  }
  return { ok: false, reason: '이 부위에는 제안된 장비를 적용할 수 없습니다.' };
}

export type TrialProposalApplication = { ok: true; draft: LumiDraft; targetName: string } |
  { ok: false; reason: string };

export function applyProposalToLumiDraft(data: GameData, current: LumiDraft,
  atProposal: LumiDraft, proposal: LumiProposal): TrialProposalApplication {
  const slot = proposal.slot;
  if (proposal.buildTarget !== 'lumi' || data.metadata.source !== 'official-api' ||
    !/^official:item:\d+$/.test(proposal.itemId) || !['weapon', 'chest', 'head', 'arm', 'leg'].includes(slot))
    return { ok: false, reason: 'LUMI 시험 빌드에 적용할 수 없는 제안이에요.' };
  if (current.selection.characterId !== atProposal.selection.characterId ||
    current.selection.weaponTypeId !== atProposal.selection.weaponTypeId ||
    current.selection.characterId !== proposal.characterId || current.selection.weaponTypeId !== proposal.weaponTypeId ||
    current.characterLevel !== atProposal.characterLevel || current.masteryLevel !== atProposal.masteryLevel ||
    current.selection.equipment[slot] !== atProposal.selection.equipment[slot] ||
    current.lateTrial[slot] !== atProposal.lateTrial[slot] ||
    current.lateEnabled[slot] !== atProposal.lateEnabled[slot])
    return { ok: false, reason: '제안 이후 빌드나 레벨이 바뀌었어요. 현재 상태로 다시 비교해 주세요.' };
  const item = data.equipment.find((entry) => entry.id === proposal.itemId);
  if (!item || item.name !== proposal.name || item.slot !== slot || item.rarity !== proposal.rarity ||
    (item.usage?.ownerCharacterId && item.usage.ownerCharacterId !== current.selection.characterId) ||
    (slot === 'weapon' && item.weaponTypeId !== current.selection.weaponTypeId))
    return { ok: false, reason: '현재 실험체·무기에 호환되는 장비가 아니에요.' };
  const baseline = proposal.basis === 'epic' ? atProposal.selection.equipment[slot]
    : atProposal.lateEnabled[slot] && atProposal.lateTrial[slot]
      ? atProposal.lateTrial[slot] : atProposal.selection.equipment[slot];
  if (proposal.currentItemId !== baseline)
    return { ok: false, reason: '제안 당시 비교한 장비와 현재 장비가 달라요. 다시 비교해 주세요.' };
  if (proposal.target === 'epic' && proposal.rarity === 'epic') {
    const next = selectLumiEquipment(current, slot, item.id, data);
    if (next.selection.equipment[slot] !== item.id || next.selection.equipment[slot] === current.selection.equipment[slot])
      return { ok: false, reason: '이 영웅 장비는 LUMI 시험 빌드에 적용할 수 없어요.' };
    return { ok: true, draft: proposal.basis === 'current'
      ? { ...next, lateEnabled: { ...next.lateEnabled, [slot]: false } } : next,
    targetName: 'LUMI 시험 빌드의 영웅 장비' };
  }
  if (proposal.target === 'late' && ['legendary', 'mythic'].includes(proposal.rarity)) {
    const selected = selectLumiLateEquipment(current, slot, item.id, data);
    if (selected.lateTrial[slot] !== item.id) return { ok: false, reason: '후반 장비를 선택할 수 없어요.' };
    return { ok: true, draft: { ...selected, lateEnabled: { ...selected.lateEnabled, [slot]: true } },
      targetName: 'LUMI 시험 빌드의 후반 장비' };
  }
  return { ok: false, reason: '제안된 장비를 적용할 수 없어요.' };
}
