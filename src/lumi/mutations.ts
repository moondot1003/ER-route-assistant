import { epicEquipmentOptions } from '../domain/equipmentSelection';
import { lateEquipmentOptions } from '../domain/buildSelections';
import { calculateLumiStats } from '../domain/lumiStats';
import { summarizeLumiStats } from '../domain/lumiStatSummary';
import { previewLumiEquipment, selectLumiEquipment, selectLumiLateEquipment, type LumiDraft } from '../domain/lumiBuild';
import type { EquipmentSlot, GameData } from '../domain/models';

export type LumiMutationName = 'set_lumi_equipment' | 'set_lumi_level' | 'set_lumi_late_enabled';
export interface LumiMutationCall { name: LumiMutationName; args: Record<string, unknown> }
export interface LumiMutationOutcome { draft: LumiDraft; result: Record<string, unknown> }
const slots = ['weapon', 'chest', 'head', 'arm', 'leg'] as const;
const slotNames: Record<EquipmentSlot, string> = {
  weapon: '무기', chest: '옷', head: '머리', arm: '팔/장식', leg: '다리',
};
const normalize = (name: string) => name.normalize('NFKC').replace(/\s+/gu, '').toLocaleLowerCase('ko-KR');
const fail = (draft: LumiDraft, reason: string): LumiMutationOutcome => ({ draft, result: { success: false, reason } });
const stats = (data: GameData, draft: LumiDraft) => {
  const rows = summarizeLumiStats(calculateLumiStats(data, draft.selection.characterId,
    draft.selection.weaponTypeId, previewLumiEquipment(draft, data), draft.characterLevel, draft.masteryLevel));
  return Object.fromEntries(rows.map((row) => [row.label, row.tokens.map((part) => part.text).join('')]));
};

/** Mutations are provisional until the chat turn completes; callers commit the returned draft. */
export function executeLumiMutation(call: LumiMutationCall, data: GameData, draft: LumiDraft): LumiMutationOutcome {
  if (!call.args || typeof call.args !== 'object' || Array.isArray(call.args)) return fail(draft, '잘못된 변경 입력이에요.');
  if (call.name === 'set_lumi_level') {
    const { kind, level } = call.args;
    if (!Object.keys(call.args).every((key) => ['kind', 'level'].includes(key)) ||
      !['character', 'mastery'].includes(kind as string) || !Number.isInteger(level) ||
      (level as number) < 1 || (level as number) > 20) return fail(draft, '레벨은 1~20 사이에서 지정해 주세요.');
    const field = kind === 'character' ? 'characterLevel' : 'masteryLevel';
    const next = { ...draft, [field]: level as number };
    return { draft: next, result: { success: true, build: 'LUMI 시험 빌드',
      changed: kind === 'character' ? '실험체 레벨' : '무기 숙련도 레벨', level, stats: stats(data, next) } };
  }
  if (call.name === 'set_lumi_equipment') {
    const { slot, itemName, placement } = call.args;
    if (!Object.keys(call.args).every((key) => ['slot', 'itemName', 'placement'].includes(key)) ||
      !slots.includes(slot as EquipmentSlot) || typeof itemName !== 'string' || !itemName.trim() ||
      itemName.length > 100 || (placement !== undefined && !['epic', 'late'].includes(placement as string)))
      return fail(draft, '부위와 장비 이름을 확인해 주세요.');
    const typedSlot = slot as EquipmentSlot;
    const options = [...epicEquipmentOptions(data.equipment, typedSlot, draft.selection.weaponTypeId,
      draft.selection.characterId), ...lateEquipmentOptions(data.equipment, typedSlot,
      draft.selection.weaponTypeId, draft.selection.characterId)];
    const matches = options.filter((item) => normalize(item.name) === normalize(itemName));
    if (matches.length !== 1) return fail(draft, matches.length
      ? '같은 이름으로 해석되는 장비가 여러 개예요. 등급을 포함해 다시 알려주세요.'
      : `${slotNames[typedSlot]} 부위에서 호환되는 공식 장비를 찾지 못했어요.`);
    const item = matches[0];
    if (data.metadata.source !== 'official-api' || !/^official:item:\d+$/.test(item.id))
      return fail(draft, '공식 장비 ID를 확인할 수 없어 변경하지 않았어요.');
    const destination = item.rarity === 'epic' ? 'epic' : 'late';
    if (placement !== undefined && placement !== destination)
      return fail(draft, '지정한 장비 등급과 선택 위치가 맞지 않아요.');
    const selected = destination === 'epic' ? selectLumiEquipment(draft, typedSlot, item.id, data)
      : selectLumiLateEquipment(draft, typedSlot, item.id, data);
    const next = destination === 'epic' && selected.selection.equipment[typedSlot] === item.id &&
      selected.lateEnabled[typedSlot]
      ? { ...selected, lateEnabled: { ...selected.lateEnabled, [typedSlot]: false } } : selected;
    const changed = destination === 'epic' ? next.selection.equipment[typedSlot] === item.id
      : next.lateTrial[typedSlot] === item.id;
    if (!changed) return fail(draft, '고정 장비이거나 현재 빌드에 적용할 수 없어요.');
    return { draft: next, result: { success: true, build: 'LUMI 시험 빌드',
      changed: `${slotNames[typedSlot]} ${destination === 'epic' ? '영웅 장비' : '후반 장비'}`,
      itemId: item.id, name: item.name, rarity: item.rarity,
      ...(destination === 'late' ? { applied: next.lateEnabled[typedSlot],
        note: next.lateEnabled[typedSlot] ? '후반 교체가 적용 중이에요.' : '후반 장비를 선택했지만 적용 체크는 꺼져 있어요.' } : {}),
      stats: stats(data, next) } };
  }
  if (call.name === 'set_lumi_late_enabled') {
    const { slot, enabled } = call.args;
    if (Object.keys(call.args).length !== 2 || !slots.includes(slot as EquipmentSlot) || typeof enabled !== 'boolean')
      return fail(draft, '후반 장비 부위와 적용 여부를 확인해 주세요.');
    const typedSlot = slot as EquipmentSlot;
    if (enabled && !draft.lateTrial[typedSlot]) return fail(draft, '해당 부위에 선택한 후반 장비가 없어요.');
    if (data.equipment.find((item) => item.id === draft.selection.equipment[typedSlot])?.usage?.lockedSlot)
      return fail(draft, '고정 장비 부위는 후반 장비로 교체할 수 없어요.');
    const next = { ...draft, lateEnabled: { ...draft.lateEnabled, [typedSlot]: enabled } };
    return { draft: next, result: { success: true, build: 'LUMI 시험 빌드',
      changed: `${slotNames[typedSlot]} 후반 장비 적용`, enabled, stats: stats(data, next) } };
  }
  return fail(draft, '지원하지 않는 변경이에요.');
}
