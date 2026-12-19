import { acquisitionForBasicMaterialWithData, calculateSelectedEquipmentMaterials } from '../data/craftingRequirements';
import { epicEquipmentOptions, equipmentSlotLabels, equipmentSlots } from '../domain/equipmentSelection';
import { lateEquipmentOptions } from '../domain/buildSelections';
import { previewLumiEquipment, type LumiDraft } from '../domain/lumiBuild';
import { calculateLumiStats } from '../domain/lumiStats';
import { formatLumiNumber, summarizeLumiStats } from '../domain/lumiStatSummary';
import { recommendRoutes } from '../domain/routeRecommendations';
import type { Equipment, EquipmentSelection, EquipmentSlot, GameData } from '../domain/models';
import type { LumiStatKey } from '../domain/lumiStatSummary';

export type LumiToolName = 'get_build_stats' | 'find_equipment_candidates' | 'compare_equipment' |
  'get_crafting_materials' | 'get_route_recommendations';
export interface LumiToolCall { name: LumiToolName; args: Record<string, unknown>; reason: string }
export interface LumiToolResult { name: LumiToolName; result: Record<string, unknown> }

const slots = new Set<string>(equipmentSlots);
const rarityOrder = ['epic', 'legendary', 'mythic'] as const;
const rarities = new Set<string>(rarityOrder);
const rarityLabels: Record<typeof rarityOrder[number], string> = {
  epic: '영웅', legendary: '전설', mythic: '초월',
};
const bases = new Set(['epic', 'current']);
const goals = new Set<LumiStatKey>([
  'maxHp', 'hpRegen', 'defense', 'cooldownReduction', 'moveSpeed', 'attackPower',
  'skillAmp', 'attackSpeed', 'criticalStrikeChance', 'penetrationDefense',
]);
const lineText = (line: ReturnType<typeof summarizeLumiStats>[number]) =>
  line.tokens.map((part) => `${part.text}${part.delta ? ` ${part.delta}` : ''}`).join('');
const plainText = (line: ReturnType<typeof summarizeLumiStats>[number]) => line.tokens.map((part) => part.text).join('');
const bonusSpeedText = (rows: ReturnType<typeof calculateLumiStats>) => {
  const value = rows.find((line) => line.key === 'extraAttackSpeedRatio')?.knownSum;
  return typeof value === 'number' && Number.isFinite(value) ? `${formatLumiNumber(value)}%` : '계산 확인 필요';
};
const comparisons = (before: ReturnType<typeof summarizeLumiStats>,
  after: ReturnType<typeof summarizeLumiStats>) => Object.fromEntries(after.map((row) => {
    const previous = before.find((entry) => entry.key === row.key)!;
    return [row.label, `${plainText(previous)} → ${plainText(row)}`];
  }));
const comparisonText = (row: ReturnType<typeof summarizeLumiStats>[number],
  before: ReturnType<typeof summarizeLumiStats>, beforeStats: ReturnType<typeof calculateLumiStats>,
  afterStats: ReturnType<typeof calculateLumiStats>) => {
  const previous = before.find((entry) => entry.key === row.key)!;
  const final = `${plainText(previous)} → ${plainText(row)}`;
  return row.key === 'attackSpeed'
    ? `추가 공속 ${bonusSpeedText(beforeStats)} → ${bonusSpeedText(afterStats)}, 최종 공속 ${final}` : final;
};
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
  basisStats: ReturnType<typeof statsWith>, before: ReturnType<typeof summarizeLumiStats>,
  item: Equipment, slot: EquipmentSlot) {
  const afterStats = statsWith(data, draft, { ...basis, [slot]: item.id });
  const after = summarizeLumiStats(afterStats, basisStats);
  return { before, after, afterStats, changes: after.filter((row) => row.tokens.some((part) => part.delta)),
    losses: after.filter((row) => row.tokens.some((part) => part.direction === 'down')) };
}

const lossPriority: readonly LumiStatKey[] = ['attackPower', 'criticalStrikeChance', 'maxHp', 'defense',
  'moveSpeed', 'skillAmp', 'cooldownReduction', 'attackSpeed', 'hpRegen', 'penetrationDefense'];
const gainSize = (line: ReturnType<typeof summarizeLumiStats>[number], goal: LumiStatKey): number => {
  if (goal === 'penetrationDefense') return 0; // Fixed and percentage penetration have incompatible units.
  const positive = line.tokens.filter((part) => part.direction === 'up');
  const value = positive.at(-1)?.delta?.replace(/[+,−%p\s]/gu, '').replaceAll(',', '');
  return value ? Number(value) || 0 : 0;
};

export function buildLumiContext(data: GameData, draft: LumiDraft): string {
  const { selection } = draft;
  const equipment = previewLumiEquipment(draft, data);
  return JSON.stringify({
    source: data.metadata.source,
    characterId: selection.characterId, weaponTypeId: selection.weaponTypeId,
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
    lateTrialSetNumber: draft.lateImportIndex + 1,
    lateEquipment: Object.fromEntries(equipmentSlots.map((slot) => [slot,
      data.equipment.find((item) => item.id === draft.lateTrial[slot])?.name ?? null])),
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
    const currentStats = selectedStats(data, draft);
    const rows = summarizeLumiStats(currentStats, reference);
    const beforeRows = summarizeLumiStats(reference);
    const afterRows = summarizeLumiStats(currentStats);
    return { name: call.name, result: { stats: Object.fromEntries(rows.map((row) => [row.label, lineText(row)])),
      comparison: comparisons(beforeRows, afterRows),
      attackSpeed: { additionalRatio: `${bonusSpeedText(reference)} → ${bonusSpeedText(currentStats)}`,
        final: `${plainText(beforeRows.find((row) => row.key === 'attackSpeed')!)} → ${plainText(afterRows.find((row) => row.key === 'attackSpeed')!)}` },
      scope: '정적 빌드의 확인된 수치만 표시. 패시브·특성·일시적 버프는 일부 제외.' } };
  }
  if (call.name === 'find_equipment_candidates') {
    const { slot = 'all', rarity = 'all', basis, goal, minimum, minimumComparison } = call.args;
    if (!Object.keys(call.args).every((key) => ['slot', 'rarity', 'basis', 'goal', 'minimum', 'minimumComparison'].includes(key)) ||
      typeof slot !== 'string' || (slot !== 'all' && !slots.has(slot)) ||
      typeof rarity !== 'string' || (rarity !== 'all' && !rarities.has(rarity)) ||
      typeof basis !== 'string' || !bases.has(basis) ||
      typeof goal !== 'string' || !goals.has(goal as LumiStatKey) ||
      ((minimum === undefined) !== (minimumComparison === undefined)) ||
      (minimum !== undefined && (goal !== 'attackSpeed' || typeof minimum !== 'number' ||
        !Number.isFinite(minimum) || minimum < 0 || minimum > 10 ||
        !['gt', 'gte'].includes(minimumComparison as string)))) throw Error('잘못된 도구 입력');
    const searchedSlots = slot === 'all' ? equipmentSlots : [slot as EquipmentSlot];
    const searchedRarities = rarity === 'all' ? rarityOrder : [rarity as typeof rarityOrder[number]];
    const baseline = equipmentAtBasis(draft, data, basis);
    const baselineStats = statsWith(data, draft, baseline);
    const baselineRows = summarizeLumiStats(baselineStats);
    const inspected = searchedSlots.flatMap((searchedSlot) => candidates(data, draft, searchedSlot)
      .filter((item) => searchedRarities.some((grade) => item.rarity === grade) && item.id !== baseline[searchedSlot])
      .map((item) => {
      const assessment = assessCandidate(data, draft, baseline, baselineStats, baselineRows, item, searchedSlot);
      const targetBefore = assessment.before.find((row) => row.key === goal)!;
      const targetAfter = assessment.after.find((row) => row.key === goal)!;
      const verified = plainText(targetBefore) !== '계산 확인 필요' && plainText(targetAfter) !== '계산 확인 필요';
      const directions = targetAfter.tokens.map((part) => part.direction).filter(Boolean);
      const improved = verified && directions.includes('up') && !directions.includes('down');
      return { item, slot: searchedSlot, assessment, targetBefore, targetAfter, verified, improved,
        gain: gainSize(targetAfter, goal as LumiStatKey) };
    }));
    const improved = inspected.filter((entry) => entry.improved)
      .sort((a, b) => b.gain - a.gain || a.item.name.localeCompare(b.item.name, 'ko'));
    const qualified = minimum === undefined ? improved : improved.filter((entry) => {
      const value = Number(plainText(entry.targetAfter).replaceAll(',', ''));
      return Number.isFinite(value) && (minimumComparison === 'gt' ? value > minimum : value >= minimum);
    });
    const selected: typeof improved = [];
    const take = (entry: typeof improved[number] | undefined) => {
      if (entry && selected.length < 8 && !selected.includes(entry)) selected.push(entry);
    };
    // Keep a representative from each requested slot and grade before filling the response limit.
    for (const searchedSlot of searchedSlots) take(qualified.find((entry) => entry.slot === searchedSlot));
    for (const searchedRarity of searchedRarities) take(qualified.find((entry) => entry.item.rarity === searchedRarity));
    for (const entry of qualified) take(entry);
    selected.sort((a, b) => b.gain - a.gain || a.item.name.localeCompare(b.item.name, 'ko'));
    const shown = selected.map(({ item, slot: itemSlot, assessment, targetBefore, targetAfter }) => {
      const losses = assessment.losses.filter((row) => row.key !== goal)
        .sort((a, b) => lossPriority.indexOf(a.key) - lossPriority.indexOf(b.key));
      const currentItem = data.equipment.find((entry) => entry.id === baseline[itemSlot]);
      return { itemId: item.id, name: item.name, slot: itemSlot,
        slotName: equipmentSlotLabels[itemSlot], rarity: item.rarity,
        rarityName: rarityLabels[item.rarity as typeof rarityOrder[number]],
        currentItemId: currentItem?.id ?? null, currentName: currentItem?.name ?? null,
        before: plainText(targetBefore), after: plainText(targetAfter),
        ...(goal === 'attackSpeed' ? { additionalAttackSpeed: {
          before: bonusSpeedText(baselineStats), after: bonusSpeedText(assessment.afterStats),
        } } : {}),
        losses: losses.slice(0, 3).map((row) => {
          return `${row.label}: ${comparisonText(row, assessment.before, baselineStats, assessment.afterStats)}`;
        }) };
    });
    const result = {
      source: data.metadata.source, basis,
      searchedSlots: searchedSlots.map((entry) => equipmentSlotLabels[entry]),
      searchedRarities: searchedRarities.map((entry) => rarityLabels[entry]), goal,
      current: searchedSlots.length === 1
        ? data.equipment.find((item) => item.id === baseline[searchedSlots[0]])?.name ?? null : null,
      compatibleCandidatesChecked: inspected.length,
      goalVerifiedCount: inspected.filter((entry) => entry.verified).length,
      goalImprovedCount: improved.length, returnedCount: shown.length,
      ...(minimum === undefined ? {} : { condition: { operator: minimumComparison === 'gt' ? '>' : '≥',
        value: minimum, matchedCount: qualified.length } }),
      candidates: shown,
      note: '호환 후보 전수 검사, 최대 8개 전달. 전체 최선 순위 아님. 고유 효과·미확인 규칙 제외.',
    };
    while (JSON.stringify(result).length > 2800 && result.candidates.length) result.candidates.pop();
    result.returnedCount = result.candidates.length;
    return { name: call.name, result };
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
    const baselineStats = statsWith(data, draft, baseline);
    const assessment = assessCandidate(data, draft, baseline, baselineStats,
      summarizeLumiStats(baselineStats), matches[0], typedSlot);
    return { name: call.name, result: { candidate: matches[0].name,
      officialId: officialItemId(matches[0]),
      rarity: matches[0].rarity, basis, slot,
      current: data.equipment.find((item) => item.id === baseline[typedSlot])?.name ?? null,
      before: Object.fromEntries(assessment.before.map((row) => [row.label, plainText(row)])),
      after: Object.fromEntries(assessment.after.map((row) => [row.label, plainText(row)])),
      changes: Object.fromEntries(assessment.changes.map((row) => [row.label,
        comparisonText(row, assessment.before, baselineStats, assessment.afterStats)])),
      additionalAttackSpeed: { before: bonusSpeedText(baselineStats),
        after: bonusSpeedText(assessment.afterStats) },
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
