import { describe, expect, it } from 'vitest';
import { localSnapshot } from '../data/localSnapshot';
import { startLumiDraft } from '../domain/lumiBuild';
import { emptySelectionState } from '../domain/selectionState';
import type { Equipment, GameData } from '../domain/models';
import { executeLumiTool, type LumiToolCall } from './tools';

const zeroStats = { attackPower: 0, defense: 0, maxHp: 0, hpRegen: 0, skillAmp: 0,
  cooldownReduction: 0, moveSpeed: 0, moveSpeedRatio: 0, attackSpeedRatio: 0,
  criticalStrikeChance: 0, penetrationDefense: 0, penetrationDefenseRatio: 0,
  attackPowerByLv: 0, defenseByLv: 0, maxHpByLv: 0, skillAmpByLevel: 0,
  hpRegenRatio: 0, skillAmpRatio: 0 };
const equipment = (id: number, name: string, slot: Equipment['slot'],
  attackSpeedRatio = 0, defense = 0, rarity: Equipment['rarity'] = 'epic'): Equipment => ({
  id: `official:item:${id}`, name, slot, rarity,
  ...(slot === 'weapon' ? { weaponTypeId: 'crossbow' as const } : {}),
  numericStats: { ...zeroStats, attackSpeedRatio, defense },
});
const items = [
  equipment(1, '시험 석궁', 'weapon'), equipment(2, '시험 옷', 'chest'),
  equipment(100, '기존 머리', 'head'), equipment(3, '시험 팔', 'arm'), equipment(4, '시험 다리', 'leg'),
  equipment(101, '여우 가면', 'head', 0.2, -5),
  equipment(102, '카우보이 모자', 'head', 0.1),
  equipment(103, '후반 머리', 'head', 0.3, 0, 'legendary'),
  equipment(104, '느린 머리', 'head', -0.1),
  { ...equipment(105, '공속 미확인 머리', 'head'), numericStats: { defense: 0 } },
];
const data: GameData = { ...localSnapshot,
  metadata: { ...localSnapshot.metadata, source: 'official-api' },
  characters: [{ id: 'official:character:1', name: '시험 실험체', supportedWeaponTypes: ['crossbow'],
    baseStats: { ...zeroStats, attackSpeed: 0.1, attackSpeedLimit: 2.5, attackSpeedMin: 0.2,
      maxHp: 500, moveSpeed: 3.5 },
    levelGrowthStats: { ...zeroStats, attackSpeed: 0, attackSpeedRatio: 0 },
    weaponMasteryBonuses: [{ weaponTypeId: 'crossbow', uniformSections: true,
      perLevel: { attackSpeedRatio: 0 } }] }],
  weaponTypes: localSnapshot.weaponTypes.map((entry) => entry.id === 'crossbow'
    ? { ...entry, baseAttackSpeed: 0.5 } : entry),
  equipment: items,
};
const selection = { ...emptySelectionState(), characterId: 'official:character:1',
  weaponTypeId: 'crossbow' as const,
  equipment: { weapon: items[0].id, chest: items[1].id, head: items[2].id,
    arm: items[3].id, leg: items[4].id } };
const draft = startLumiDraft(selection);
const run = (name: LumiToolCall['name'], args: Record<string, unknown>, current = draft) =>
  executeLumiTool({ name, args, reason: 'test' }, data, current).result;

describe('LUMI equipment exploration', () => {
  it('checks every compatible candidate and reports only verified target gains with losses', () => {
    const result = run('find_equipment_candidates',
      { slot: 'head', rarity: 'epic', basis: 'epic', goal: 'attackSpeed' });
    expect(result).toMatchObject({ source: 'official-api', current: '기존 머리',
      searchedSlots: ['머리'], searchedRarities: ['영웅'],
      compatibleCandidatesChecked: 4, goalVerifiedCount: 3, goalImprovedCount: 2,
      returnedCount: 2 });
    expect(result.candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: '여우 가면', itemId: 'official:item:101', before: '0.6', after: '0.72',
        additionalAttackSpeed: { before: '0%', after: '20%' },
        losses: expect.arrayContaining([expect.stringContaining('방어력')]) }),
      expect.objectContaining({ name: '카우보이 모자', after: '0.66' }),
    ]));
    expect(JSON.stringify(result).length).toBeLessThan(4000);
    expect(draft.selection.equipment.head).toBe(items[2].id);
  });

  it('explores all five slots and all three candidate grades in one bounded read-only result', () => {
    const expanded: GameData = { ...data, equipment: [...items,
      equipment(201, '대체 석궁', 'weapon', 0.3, 0, 'mythic'),
      equipment(202, '대체 옷', 'chest', 0.05, 0, 'legendary'),
      { ...equipment(203, '대체 팔', 'arm', 0.12), numericStats: { ...zeroStats,
        attackSpeedRatio: 0.12, attackPower: -10, criticalStrikeChance: -0.05 } },
      equipment(204, '대체 다리', 'leg', 0.08),
      equipment(205, '경계 공속 머리', 'head', 0.8),
    ] };
    const result = executeLumiTool({ name: 'find_equipment_candidates',
      args: { basis: 'epic', goal: 'attackSpeed' }, reason: 'test' }, expanded, draft).result;
    expect(result).toMatchObject({ searchedSlots: ['무기', '옷', '머리', '팔/장식', '다리'],
      searchedRarities: ['영웅', '전설', '초월'], compatibleCandidatesChecked: 10,
      goalVerifiedCount: 9, goalImprovedCount: 8 });
    const shown = result.candidates as { slotName: string; rarityName: string; name: string }[];
    expect(new Set(shown.map((entry) => entry.slotName))).toEqual(new Set(['무기', '옷', '머리', '팔/장식', '다리']));
    expect(new Set(shown.map((entry) => entry.rarityName))).toEqual(new Set(['영웅', '전설', '초월']));
    expect(shown.every((entry) => expanded.equipment.some((item) => item.name === entry.name))).toBe(true);
    expect(result.candidates).toEqual(expect.arrayContaining([expect.objectContaining({ name: '대체 팔',
      losses: expect.arrayContaining([expect.stringContaining('공격력'), expect.stringContaining('치명타 확률')]),
    })]));
    expect(result.returnedCount).toBeGreaterThanOrEqual(5);
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(2800);
    expect(draft.selection.equipment).toEqual(selection.equipment);
  });

  it('keeps strict greater-than separate from greater-than-or-equal at 1.4', () => {
    const expanded: GameData = { ...data, equipment: [...items,
      equipment(301, '정확히 경계', 'head', 4 / 3),
      equipment(302, '경계 초과', 'head', 1.35),
      equipment(303, '경계 미달', 'head', 1.28),
    ] };
    const query = (minimumComparison: 'gt' | 'gte') => executeLumiTool({
      name: 'find_equipment_candidates', reason: 'test',
      args: { slot: 'head', rarity: 'epic', basis: 'epic', goal: 'attackSpeed',
        minimum: 1.4, minimumComparison },
    }, expanded, draft).result;
    const gt = query('gt');
    const gte = query('gte');
    expect(gt.condition).toMatchObject({ operator: '>', value: 1.4, matchedCount: 1 });
    expect((gt.candidates as { name: string }[]).map((entry) => entry.name)).toEqual(['경계 초과']);
    expect(gte.condition).toMatchObject({ operator: '≥', value: 1.4, matchedCount: 2 });
    expect((gte.candidates as { name: string }[]).map((entry) => entry.name)).toEqual(['경계 초과', '정확히 경계']);
  });

  it('resolves whitespace variants and compares the requested basis without modifying the build', () => {
    const compare = run('compare_equipment', { slot: 'head', candidateName: '여우가면', basis: 'epic' });
    expect(compare).toMatchObject({ candidate: '여우 가면', current: '기존 머리',
      before: { '공격 속도': '0.6' }, after: { '공격 속도': '0.72' },
      additionalAttackSpeed: { before: '0%', after: '20%' },
      changes: { '공격 속도': '추가 공속 0% → 20%, 최종 공속 0.6 → 0.72', '방어력': '0 → -5' },
      losses: expect.arrayContaining(['방어력']) });
    const late = { ...draft, lateTrial: { ...draft.lateTrial, head: items[7].id },
      lateEnabled: { ...draft.lateEnabled, head: true } };
    const later = run('compare_equipment', { slot: 'head', candidateName: '여우가면', basis: 'current' }, late);
    expect(later).toMatchObject({ current: '후반 머리', before: { '공격 속도': '0.78' },
      after: { '공격 속도': '0.72' } });
    expect(run('compare_equipment', { slot: 'head', candidateName: '없는 장비' }))
      .toMatchObject({ error: 'equipment-not-found', matches: [] });
    expect(run('compare_equipment', { slot: 'head', candidateName: '공속 미확인 머리', basis: 'epic' }))
      .toMatchObject({ after: { '공격 속도': '계산 확인 필요' },
        additionalAttackSpeed: { before: '0%', after: '계산 확인 필요' } });
    const ambiguous = executeLumiTool({ name: 'compare_equipment',
      args: { slot: 'head', candidateName: '여우가면', basis: 'epic' }, reason: 'test' },
    { ...data, equipment: [...items, equipment(106, '여우가면', 'head', 0.15)] }, draft).result;
    expect(ambiguous).toMatchObject({ error: 'ambiguous-equipment-name', matches: [
      { name: '여우 가면' }, { name: '여우가면' },
    ] });
  });

  it('uses the same final display values for build lookup, ordinary losses, and cooldown pairs', () => {
    const changedData: GameData = { ...data, equipment: data.equipment.map((item) => item.id === 'official:item:101'
      ? { ...item, numericStats: { ...item.numericStats, maxHp: 160, cooldownReduction: 25 } } : item) };
    const compared = executeLumiTool({ name: 'compare_equipment', reason: 'test',
      args: { slot: 'head', candidateName: '여우 가면', basis: 'epic' } }, changedData, draft).result;
    expect(compared).toMatchObject({ changes: {
      '최대 체력': '500 → 660', '방어력': '0 → -5',
      '쿨타임 감소': '0 (0%) → 25 (20%)',
    } });
    const replacement = { ...draft, selection: { ...draft.selection,
      equipment: { ...draft.selection.equipment, head: 'official:item:101' } } };
    const lookup = executeLumiTool({ name: 'get_build_stats', args: {}, reason: 'test' },
      changedData, replacement).result;
    expect(lookup).toMatchObject({ comparison: {
      '최대 체력': '500 → 660', '방어력': '0 → -5',
      '쿨타임 감소': '0 (0%) → 25 (20%)', '공격 속도': '0.6 → 0.72',
    }, attackSpeed: { additionalRatio: '0% → 20%', final: '0.6 → 0.72' } });
    expect(JSON.stringify(lookup).length).toBeLessThan(4000);
    const candidates = executeLumiTool({ name: 'find_equipment_candidates', reason: 'test',
      args: { slot: 'head', rarity: 'epic', basis: 'epic', goal: 'cooldownReduction' } },
    changedData, draft).result.candidates as { name: string; before: string; after: string }[];
    expect(candidates.find((item) => item.name === '여우 가면')).toMatchObject({
      before: '0 (0%)', after: '25 (20%)',
    });
  });

  it('shares half-second regeneration values across baseline, trial, lookup, and equipment comparison', () => {
    const boots = { ...equipment(204402, '경량화 부츠', 'leg'),
      numericStats: { ...zeroStats, hpRegenRatio: 0.25 } };
    const adjusted: GameData = { ...data,
      characters: data.characters.map((character) => ({ ...character,
        baseStats: { ...character.baseStats, hpRegen: 1.8 },
        levelGrowthStats: { ...character.levelGrowthStats, hpRegen: 0.09 } })),
      equipment: [...data.equipment, boots] };
    const atTen = { ...draft, characterLevel: 10 };
    const compare = executeLumiTool({ name: 'compare_equipment', reason: 'test',
      args: { slot: 'leg', candidateName: '경량화 부츠', basis: 'epic' } }, adjusted, atTen).result;
    expect(compare).toMatchObject({ before: { '체력 재생': '2.61' }, after: { '체력 재생': '3.26' },
      changes: { '체력 재생': '2.61 → 3.26' } });
    const trial = { ...atTen, selection: { ...atTen.selection,
      equipment: { ...atTen.selection.equipment, leg: boots.id } } };
    const lookup = executeLumiTool({ name: 'get_build_stats', args: {}, reason: 'test' }, adjusted, trial).result;
    expect(lookup).toMatchObject({ stats: { '체력 재생': '3.26 +0.65' },
      comparison: { '체력 재생': '2.61 → 3.26' } });
    const candidates = executeLumiTool({ name: 'find_equipment_candidates', reason: 'test',
      args: { slot: 'leg', rarity: 'epic', basis: 'epic', goal: 'hpRegen' } }, adjusted, atTen).result;
    expect(candidates.candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ itemId: boots.id, before: '2.61', after: '3.26' }),
    ]));
  });
});
