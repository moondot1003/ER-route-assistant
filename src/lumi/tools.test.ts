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
      compatibleCandidatesChecked: 4, goalVerifiedCount: 3, goalImprovedCount: 2,
      returnedCount: 2 });
    expect(result.candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: '여우 가면', officialId: '101', before: '0.6', after: '0.72',
        losses: expect.arrayContaining([expect.stringContaining('방어력')]) }),
      expect.objectContaining({ name: '카우보이 모자', after: '0.66' }),
    ]));
    expect(JSON.stringify(result).length).toBeLessThan(4000);
    expect(draft.selection.equipment.head).toBe(items[2].id);
  });

  it('resolves whitespace variants and compares the requested basis without modifying the build', () => {
    const compare = run('compare_equipment', { slot: 'head', candidateName: '여우가면', basis: 'epic' });
    expect(compare).toMatchObject({ candidate: '여우 가면', current: '기존 머리',
      before: { '공격 속도': '0.6' }, after: { '공격 속도': '0.72' },
      losses: expect.arrayContaining(['방어력']) });
    const late = { ...draft, lateTrial: { ...draft.lateTrial, head: items[7].id },
      lateEnabled: { ...draft.lateEnabled, head: true } };
    const later = run('compare_equipment', { slot: 'head', candidateName: '여우가면', basis: 'current' }, late);
    expect(later).toMatchObject({ current: '후반 머리', before: { '공격 속도': '0.78' },
      after: { '공격 속도': '0.72' } });
    expect(run('compare_equipment', { slot: 'head', candidateName: '없는 장비' }))
      .toMatchObject({ error: 'equipment-not-found', matches: [] });
    const ambiguous = executeLumiTool({ name: 'compare_equipment',
      args: { slot: 'head', candidateName: '여우가면', basis: 'epic' }, reason: 'test' },
    { ...data, equipment: [...items, equipment(106, '여우가면', 'head', 0.15)] }, draft).result;
    expect(ambiguous).toMatchObject({ error: 'ambiguous-equipment-name', matches: [
      { name: '여우 가면' }, { name: '여우가면' },
    ] });
  });
});
