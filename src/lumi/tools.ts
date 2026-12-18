import { acquisitionForBasicMaterialWithData, calculateSelectedEquipmentMaterials } from '../data/craftingRequirements';
import { epicEquipmentOptions, equipmentSlots } from '../domain/equipmentSelection';
import { lateEquipmentOptions } from '../domain/buildSelections';
import { previewLumiEquipment, type LumiDraft } from '../domain/lumiBuild';
import { calculateLumiStats } from '../domain/lumiStats';
import { summarizeLumiStats } from '../domain/lumiStatSummary';
import { recommendRoutes } from '../domain/routeRecommendations';
import type { Equipment, EquipmentSelection, EquipmentSlot, GameData } from '../domain/models';
import type { LumiStatKey } from '../domain/lumiStatSummary';

export type LumiToolName = 'get_build_stats' | 'find_equipment_candidates' | 'compare_equipment' |
  'get_crafting_materials' | 'get_route_recommendations';
export interface LumiToolCall { name: LumiToolName; args: Record<string, unknown>; reason: string }
export interface LumiToolResult { name: LumiToolName; result: Record<string, unknown> }

const slots = new Set<string>(equipmentSlots);
const rarities = new Set(['epic', 'legendary', 'mythic']);
const bases = new Set(['epic', 'current']);
const goals = new Set<LumiStatKey>([
  'maxHp', 'hpRegen', 'defense', 'cooldownReduction', 'moveSpeed', 'attackPower',
  'skillAmp', 'attackSpeed', 'criticalStrikeChance', 'penetrationDefense',
]);
const lineText = (line: ReturnType<typeof summarizeLumiStats>[number]) =>
  line.tokens.map((part) => `${part.text}${part.delta ? ` ${part.delta}` : ''}`).join('');
const plainText = (line: ReturnType<typeof summarizeLumiStats>[number]) => line.tokens.map((part) => part.text).join('');
const normalizeName = (name: string) => name.normalize('NFKC').replace(/\s+/gu, '').toLocaleLowerCase('ko-KR');
const officialItemId = (item: Equipment) => /^official:item:(\d+)$/.exec(item.id)?.[1] ?? null;

function equipmentAtBasis(draft: LumiDraft, data: GameData, basis: string): EquipmentSelection {
  return basis === 'epic' ? draft.selection.equipment : previewLumiEquipment(draft, data);
}

function candidates(data: GameData, draft: LumiDraft, slot: EquipmentSlot): Equipment[] {
  const { selection } = draft;
  const current = data.equipment.find((item) => item.id === selection.equipment[slot]);
  // An automatically granted fixed item cannot be replaced by a candidate.
  if (current?.usage?.autoSelect && current.usage.lockedSlot) return [current];
  return [...epicEquipmentOptions(data.equipment, slot, selection.weaponTypeId, selection.characterId),
    ...lateEquipmentOptions(data.equipment, slot, selection.weaponTypeId, selection.characterId)];
}

function statsWith(data: GameData, draft: LumiDraft, equipment: EquipmentSelection) {
  const { selection } = draft;
  return calculateLumiStats(data, selection.characterId, selection.weaponTypeId,
    equipment, draft.characterLevel, draft.masteryLevel);
}

function assessCandidate(data: GameData, draft: LumiDraft, basis: EquipmentSelection,
  item: Equipment, slot: EquipmentSlot) {
  const before = summarizeLumiStats(statsWith(data, draft, basis));
  const after = summarizeLumiStats(statsWith(data, draft, { ...basis, [slot]: item.id }),
    statsWith(data, draft, basis));
  return { before, after, changes: after.filter((row) => row.tokens.some((part) => part.delta)),
    losses: after.filter((row) => row.tokens.some((part) => part.direction === 'down')) };
}

export function buildLumiContext(data: GameData, draft: LumiDraft): string {
  const { selection } = draft;
  const equipment = previewLumiEquipment(draft, data);
  return JSON.stringify({
    source: data.metadata.source,
    character: data.characters.find((entry) => entry.id === selection.characterId)?.name ?? null,
    weaponType: data.weaponTypes.find((entry) => entry.id === selection.weaponTypeId)?.ko ?? null,
    characterLevel: draft.characterLevel, masteryLevel: draft.masteryLevel,
    tacticalSkill: data.tacticalSkills.find((entry) => entry.id === selection.tacticalSkillId)?.name ?? null,
    traits: Object.fromEntries(Object.entries(selection.traits).map(([slot, id]) => [slot,
      typeof id === 'number' ? data.traits.find((entry) => entry.id === id)?.name ?? null : id])),
    equipment: Object.fromEntries(equipmentSlots.map((slot) => [slot,
      data.equipment.find((item) => item.id === equipment[slot])?.name ?? null])),
    epicEquipment: Object.fromEntries(equipmentSlots.map((slot) => [slot,
      data.equipment.find((item) => item.id === selection.equipment[slot])?.name ?? null])),
    lateApplied: { ...draft.lateEnabled },
  });
}

function selectedStats(data: GameData, draft: LumiDraft) {
  const selection = draft.selection;
  return calculateLumiStats(data, selection.characterId, selection.weaponTypeId,
    previewLumiEquipment(draft, data), draft.characterLevel, draft.masteryLevel);
}

function requiredMaterials(data: GameData, draft: LumiDraft) {
  const selection = draft.selection;
  return calculateSelectedEquipmentMaterials(selection.equipment, selection.weaponTypeId, data, selection.characterId)
    .basicMaterials.map((material) => acquisitionForBasicMaterialWithData(material, data));
}

export function executeLumiTool(call: LumiToolCall, data: GameData, draft: LumiDraft): LumiToolResult {
  if (!call || !call.args || typeof call.args !== 'object' || Array.isArray(call.args)) throw Error('잘못된 도구 입력');
  if (call.name === 'get_build_stats') {
    if (Object.keys(call.args).length) throw Error('잘못된 도구 입력');
    const reference = calculateLumiStats(data, draft.importedSelection.characterId,
      draft.importedSelection.weaponTypeId, draft.importedSelection.equipment, draft.characterLevel, draft.masteryLevel);
    const rows = summarizeLumiStats(selectedStats(data, draft), reference);
    return { name: call.name, result: { stats: Object.fromEntries(rows.map((row) => [row.label, lineText(row)])),
      scope: '정적 빌드의 확인된 수치만 표시. 패시브·특성·일시적 버프는 일부 제외.' } };
  }
  if (call.name === 'find_equipment_candidates') {
    const { slot, rarity, basis, goal } = call.args;
    if (Object.keys(call.args).length !== 4 || typeof slot !== 'string' || !slots.has(slot) ||
      typeof rarity !== 'string' || !rarities.has(rarity) || typeof basis !== 'string' || !bases.has(basis) ||
      typeof goal !== 'string' || !goals.has(goal as LumiStatKey)) throw Error('잘못된 도구 입력');
    const typedSlot = slot as EquipmentSlot;
    const baseline = equipmentAtBasis(draft, data, basis);
    const options = candidates(data, draft, typedSlot).filter((item) => item.rarity === rarity && item.id !== baseline[typedSlot]);
    const inspected = options.map((item) => {
      const assessment = assessCandidate(data, draft, baseline, item, typedSlot);
      const targetBefore = assessment.before.find((row) => row.key === goal)!;
      const targetAfter = assessment.after.find((row) => row.key === goal)!;
      const verified = plainText(targetBefore) !== '계산 확인 필요' && plainText(targetAfter) !== '계산 확인 필요';
      const directions = targetAfter.tokens.map((part) => part.direction).filter(Boolean);
      const improved = verified && directions.includes('up') && !directions.includes('down');
      return { item, assessment, targetBefore, targetAfter, verified, improved };
    });
    const improved = inspected.filter((entry) => entry.improved);
    const shown = improved.slice(0, 8).map(({ item, assessment, targetBefore, targetAfter }) => ({
      name: item.name, officialId: officialItemId(item),
      before: plainText(targetBefore), after: plainText(targetAfter),
      change: lineText(targetAfter),
      losses: assessment.losses.filter((row) => row.key !== goal).slice(0, 3)
        .map((row) => `${row.label}: ${lineText(row)}`),
      moreLosses: Math.max(0, assessment.losses.filter((row) => row.key !== goal).length - 3),
    }));
    return { name: call.name, result: {
      source: data.metadata.source, basis, slot, rarity, goal,
      current: data.equipment.find((item) => item.id === baseline[typedSlot])?.name ?? null,
      compatibleCandidatesChecked: inspected.length,
      goalVerifiedCount: inspected.filter((entry) => entry.verified).length,
      goalImprovedCount: improved.length, returnedCount: shown.length,
      candidates: shown, displayOrder: '한국어 이름순 앞 8개; 목표 수치 순위 아님',
      note: '현재 카탈로그의 호환 장비만 검사; 고유 효과·미확인 수치는 순위에 반영하지 않음',
    } };
  }
  if (call.name === 'compare_equipment') {
    const { slot, candidateName, basis = 'current' } = call.args;
    if (!Object.keys(call.args).every((key) => ['slot', 'candidateName', 'basis'].includes(key)) ||
      typeof slot !== 'string' || !slots.has(slot) || typeof basis !== 'string' || !bases.has(basis) ||
      typeof candidateName !== 'string' || candidateName.length > 100 || !candidateName.trim()) throw Error('잘못된 도구 입력');
    const typedSlot = slot as EquipmentSlot;
    const options = candidates(data, draft, typedSlot);
    const matches = options.filter((item) => normalizeName(item.name) === normalizeName(candidateName));
    if (matches.length !== 1) return { name: call.name, result: {
      error: matches.length ? 'ambiguous-equipment-name' : 'equipment-not-found',
      matches: matches.slice(0, 8).map((item) => ({ name: item.name, rarity: item.rarity })),
    } };
    const baseline = equipmentAtBasis(draft, data, basis);
    const assessment = assessCandidate(data, draft, baseline, matches[0], typedSlot);
    return { name: call.name, result: { candidate: matches[0].name,
      officialId: officialItemId(matches[0]),
      rarity: matches[0].rarity, basis, slot,
      current: data.equipment.find((item) => item.id === baseline[typedSlot])?.name ?? null,
      before: Object.fromEntries(assessment.before.map((row) => [row.label, plainText(row)])),
      after: Object.fromEntries(assessment.after.map((row) => [row.label, plainText(row)])),
      changes: Object.fromEntries(assessment.changes.map((row) => [row.label, lineText(row)])),
      losses: assessment.losses.map((row) => row.label),
      unknown: assessment.after.filter((row) => row.tokens[0]?.text === '계산 확인 필요').map((row) => row.label),
      note: '같은 실험체·무기·레벨·숙련도·다른 장비 조건에서 비교; 고유 효과 제외',
    } };
  }
  if (call.name === 'get_crafting_materials') {
    if (Object.keys(call.args).length) throw Error('잘못된 도구 입력');
    const materials = requiredMaterials(data, draft);
    return { name: call.name, result: { scope: '시험용 영웅 목표 장비; 후반 장비 제외',
      count: materials.length, materials: materials.slice(0, 30).map(({ name, quantity }) => ({ name, quantity })) } };
  }
  if (call.name === 'get_route_recommendations') {
    if (Object.keys(call.args).length) throw Error('잘못된 도구 입력');
    const materials = requiredMaterials(data, draft);
    const routes = recommendRoutes(materials, data.regions, data.materialAvailability, 3);
    const names = new Map(data.regions.map((region) => [region.id, region.name]));
    return { name: call.name, result: { scope: '시험용 영웅 목표 장비; 지역 경유지는 파밍 지역에서 제외',
      routes: routes.map((route) => ({ farming: route.orderedRegionIds.map((id) => names.get(id) ?? id),
        drone: route.droneMaterialName, detours: route.totalViaRegions })) } };
  }
  throw Error('허용되지 않은 도구');
}
