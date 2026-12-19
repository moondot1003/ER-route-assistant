import { describe, expect, it } from 'vitest';
import { localSnapshot } from '../data/localSnapshot';
import { emptyEpicEquipmentSelection } from './equipmentSelection';
import { previewLumiEquipment, startLumiDraft } from './lumiBuild';
import type { GameData, WeaponMasteryBonus } from './models';
import { emptySelectionState } from './selectionState';
import { calculateLumiStats } from './lumiStats';
import { summarizeLumiStats } from './lumiStatSummary';

const zeros = { attackPower: 0, attackPowerByLv: 0, defense: 0, defenseByLv: 0, maxHp: 0,
  maxHpByLv: 0, hpRegen: 0, hpRegenRatio: 0, skillAmp: 0, skillAmpByLevel: 0,
  skillAmpRatio: 0, moveSpeed: 0, moveSpeedRatio: 0, attackSpeedRatio: 0,
  criticalStrikeChance: 0, cooldownReduction: 0, penetrationDefense: 0,
  penetrationDefenseRatio: 0 };
const mastery = (weaponTypeId: WeaponMasteryBonus['weaponTypeId'], perLevel: number): WeaponMasteryBonus[] =>
  [{ weaponTypeId, uniformSections: true, perLevel: { attackSpeedRatio: perLevel } }];
const character = (code: number, weaponTypeId: WeaponMasteryBonus['weaponTypeId'],
  speed: number, limit: number, min: number, masteryRate: number, attackPower = 100) => ({
  id: `official:character:${code}`, name: `실험체 ${code}`, supportedWeaponTypes: [weaponTypeId],
  baseStats: { attackPower, attackSpeed: speed, attackSpeedRatio: 0, attackSpeedLimit: limit,
    attackSpeedMin: min },
  levelGrowthStats: { attackPower: 0, attackSpeed: 0, attackSpeedRatio: 0 },
  weaponMasteryBonuses: mastery(weaponTypeId, masteryRate),
});
const data: GameData = { ...localSnapshot,
  metadata: { ...localSnapshot.metadata, source: 'official-api' },
  characters: [character(2, 'assault-rifle', 0.11, 2.5, 0, 0.035),
    character(24, 'bat', 0.045, 0.66, 0.66, 0.04),
    character(34, 'camera', 0.11, 0.66, 0.66, 0.02),
    character(57, 'camera', 0.22, 2.5, 0, 0.025),
    character(78, 'two-handed-sword', 0.12, 999, 0, 0.05),
    character(54, 'crossbow', 0.1, 1.1, 0, 0.04)],
  weaponTypes: [
    { id: 'assault-rifle', en: 'AssaultRifle', ko: '돌격 소총', baseAttackSpeed: 0.55 },
    { id: 'bat', en: 'Bat', ko: '방망이', baseAttackSpeed: 0.56 },
    { id: 'camera', en: 'Camera', ko: '카메라', baseAttackSpeed: 0.55 },
    { id: 'two-handed-sword', en: 'TwoHandSword', ko: '양손검', baseAttackSpeed: 0.56 },
    { id: 'crossbow', en: 'Crossbow', ko: '석궁', baseAttackSpeed: 0.56 },
  ],
  equipment: [
    { id: 'aya-weapon', name: '아그니', rarity: 'epic', slot: 'weapon', weaponTypeId: 'assault-rifle',
      numericStats: { ...zeros, attackSpeedRatio: 0.35 } },
    { id: 'suit', name: '광학미채 슈트', rarity: 'epic', slot: 'chest', numericStats: { ...zeros } },
    { id: 'mask', name: '여우 가면', rarity: 'epic', slot: 'head', numericStats: { ...zeros, attackSpeedRatio: 0.32 } },
    { id: 'arm', name: '미닛맨의 표식', rarity: 'epic', slot: 'arm', numericStats: { ...zeros, attackSpeedRatio: 0.18 } },
    { id: 'leg', name: '글레디에이터', rarity: 'epic', slot: 'leg', numericStats: { ...zeros, attackSpeedRatio: 0.16 } },
    { id: 'late-arm', name: '후반 팔 장비', rarity: 'legendary', slot: 'arm',
      numericStats: { ...zeros, attackSpeedRatio: 0.38 } },
  ],
};
const empty = emptyEpicEquipmentSelection();
const ayaItems = { weapon: 'aya-weapon', chest: 'suit', head: 'mask', arm: 'arm', leg: 'leg' };
const stat = (code: number, weaponTypeId: WeaponMasteryBonus['weaponTypeId'],
  equipment: typeof empty, characterLevel = 5, masteryLevel = 4) =>
  calculateLumiStats(data, `official:character:${code}`, weaponTypeId, equipment, characterLevel, masteryLevel);
const value = (rows: ReturnType<typeof calculateLumiStats>, key: string) =>
  rows.find((row) => row.key === key)?.knownSum ?? null;
const display = (rows: ReturnType<typeof calculateLumiStats>, baseline?: ReturnType<typeof calculateLumiStats>) =>
  summarizeLumiStats(rows, baseline).find((row) => row.key === 'attackSpeed')!.tokens[0];

describe('official-field attack speed calculation', () => {
  it('calculates Aya from decimals once, changes with mastery and gear, and caps at her own limit', () => {
    expect(value(stat(2, 'assault-rifle', ayaItems), 'attackSpeed')).toBeCloseTo(1.419);
    expect(value(stat(2, 'assault-rifle', ayaItems), 'extraAttackSpeedRatio')).toBeCloseTo(115);
    for (const [level, expected] of [[1, 1.3497], [4, 1.419], [20, 1.7886]]) {
      expect(value(stat(2, 'assault-rifle', ayaItems, 5, level), 'attackSpeed')).toBeCloseTo(expected);
    }
    const baseline = stat(2, 'assault-rifle', ayaItems);
    const trial = stat(2, 'assault-rifle', { ...ayaItems, arm: 'late-arm' });
    expect(value(trial, 'attackSpeed')).toBeCloseTo(1.551);
    expect(value(trial, 'extraAttackSpeedRatio')).toBeCloseTo(135);
    expect(display(trial, baseline)).toMatchObject({ text: '1.55', delta: '+0.13', direction: 'up' });
    const fast = { ...data, equipment: data.equipment.map((item) => item.id === 'late-arm'
      ? { ...item, numericStats: { ...item.numericStats, attackSpeedRatio: 5 } } : item) };
    expect(calculateLumiStats(fast, 'official:character:2', 'assault-rifle',
      { ...ayaItems, arm: 'late-arm' }, 5, 4).find((row) => row.key === 'attackSpeed')?.knownSum).toBe(2.5);
    expect(value(stat(54, 'crossbow', empty), 'attackSpeed')).toBeCloseTo(0.7656);
    expect(calculateLumiStats(fast, 'official:character:54', 'crossbow',
      { ...empty, arm: 'late-arm' }, 5, 4).find((row) => row.key === 'attackSpeed')?.knownSum).toBe(1.1);
  });

  it('preserves zero, rejects missing inputs, and applies the published low-speed correction', () => {
    const zero = stat(2, 'assault-rifle', empty);
    expect(value(zero, 'attackSpeed')).toBeCloseTo(0.66 * 1.14);
    const missing = { ...data, characters: data.characters.map((entry) => entry.id === 'official:character:2'
      ? { ...entry, baseStats: { ...entry.baseStats, attackSpeedLimit: undefined as unknown as number } } : entry) };
    expect(calculateLumiStats(missing, 'official:character:2', 'assault-rifle', empty, 5, 4)
      .find((row) => row.key === 'attackSpeed')?.knownSum).toBeNull();
    const slow = { ...data, characters: data.characters.map((entry) => entry.id === 'official:character:2'
      ? { ...entry, baseStats: { ...entry.baseStats, attackSpeed: -0.45 } } : entry) };
    expect(calculateLumiStats(slow, 'official:character:2', 'assault-rifle', empty, 5, 1)
      .find((row) => row.key === 'attackSpeed')?.knownSum).toBeCloseTo(0.2 + 0.1 * 1.035 / 2);
  });

  it('uses the checked late arm only for the trial build and computes a same-level delta', () => {
    const source = { ...emptySelectionState(), characterId: 'official:character:2',
      weaponTypeId: 'assault-rifle' as const, equipment: { ...ayaItems },
      lateEquipment: [{ ...empty, arm: 'late-arm' }] };
    const original = startLumiDraft(source);
    const baseline = stat(2, 'assault-rifle', original.selection.equipment);
    expect(value(stat(2, 'assault-rifle', previewLumiEquipment(original, data)), 'attackSpeed'))
      .toBe(value(baseline, 'attackSpeed'));
    const checked = { ...original, lateEnabled: { ...original.lateEnabled, arm: true } };
    const trial = stat(2, 'assault-rifle', previewLumiEquipment(checked, data));
    expect(display(trial, baseline)).toMatchObject({ delta: '+0.13', direction: 'up' });
    expect(source.equipment.arm).toBe('arm');
    expect(value(baseline, 'attackSpeed')).toBeCloseTo(1.419);
  });

  it('uses official fixed 0.66 for Adela and Nathapon without adding their passive damage to unrelated stats', () => {
    for (const [code, weaponType] of [[24, 'bat'], [34, 'camera']] as const) {
      const low = stat(code, weaponType, empty, 5, 1);
      const high = stat(code, weaponType, { ...empty, arm: 'late-arm' }, 5, 20);
      expect(value(low, 'attackSpeed')).toBe(0.66);
      expect(value(high, 'attackSpeed')).toBe(0.66);
      expect(value(high, 'extraAttackSpeedRatio')).toBeGreaterThan(value(low, 'extraAttackSpeedRatio')!);
      expect(value(high, 'attackPower')).toBe(value(low, 'attackPower'));
      expect(value(high, 'skillAmp')).toBe(value(low, 'skillAmp'));
      if (code === 24) expect(summarizeLumiStats(high).find((row) => row.key === 'skillAmp')?.tokens)
        .toEqual([{ text: '계산 확인 필요' }]);
    }
  });

  it('converts Martina mastery and gear speed into attack power once without inventing fire rate', () => {
    for (const [level, expected] of [[1, 100.5], [4, 102], [20, 110]]) {
      const rows = stat(57, 'camera', empty, 5, level);
      expect(value(rows, 'attackPower')).toBeCloseTo(expected);
      expect(value(rows, 'attackSpeed')).toBeNull();
    }
    const baseline = stat(57, 'camera', { ...empty, arm: 'arm' }, 5, 4);
    const trial = stat(57, 'camera', { ...empty, arm: 'late-arm' }, 5, 4);
    expect(value(baseline, 'attackPower')).toBeCloseTo(105.6);
    expect(value(trial, 'attackPower')).toBeCloseTo(109.6);
    expect(value(baseline, 'extraAttackSpeedRatio')).toBeCloseTo(28);
    expect(value(trial, 'extraAttackSpeedRatio')).toBeCloseTo(48);
    expect(summarizeLumiStats(trial, baseline).find((row) => row.key === 'attackPower')?.tokens[0])
      .toMatchObject({ text: '109.6', delta: '+4', direction: 'up' });
    expect(display(trial, baseline)).toEqual({ text: '계산 확인 필요' });
    const missing = { ...data, equipment: data.equipment.map((entry) => entry.id === 'arm'
      ? { ...entry, numericStats: { ...entry.numericStats, attackSpeedRatio: undefined } } : entry) };
    const incomplete = calculateLumiStats(missing, 'official:character:57', 'camera',
      { ...empty, arm: 'arm' }, 5, 4);
    expect(summarizeLumiStats(incomplete).find((row) => row.key === 'attackPower')?.tokens)
      .toEqual([{ text: '계산 확인 필요' }]);
    const example = { ...data, characters: data.characters.map((entry) => entry.id === 'official:character:57'
      ? { ...entry, weaponMasteryBonuses: mastery('camera', 0.1) } : entry),
    equipment: data.equipment.map((entry) => entry.id === 'arm'
      ? { ...entry, numericStats: { ...entry.numericStats, attackSpeedRatio: 0.2 } } : entry) };
    const exampleRows = calculateLumiStats(example, 'official:character:57', 'camera',
      { ...empty, arm: 'arm' }, 5, 1);
    expect(value(exampleRows, 'attackPower')).toBeCloseTo(106);
    expect(value(exampleRows, 'attackSpeed')).toBeNull();
    const officialLike = { ...data, characters: data.characters.map((entry) => entry.id === 'official:character:57'
      ? { ...entry, baseStats: { ...entry.baseStats, attackPower: 4 },
        levelGrowthStats: { ...entry.levelGrowthStats, attackPower: 4 } } : entry),
    equipment: data.equipment.map((entry) => entry.id === 'arm'
      ? { ...entry, numericStats: { ...entry.numericStats, attackPower: 24 } } : entry) };
    const officialLikeRows = calculateLumiStats(officialLike, 'official:character:57', 'camera',
      { ...empty, arm: 'arm' }, 5, 4);
    expect(value(officialLikeRows, 'attackPower')).toBeCloseTo(46.464);
  });

  it('keeps Hisui fire rate independent of mastery and gear but converts their combined ratio to attack power once', () => {
    const low = stat(78, 'two-handed-sword', { ...empty, arm: 'arm' }, 5, 1);
    const high = stat(78, 'two-handed-sword', { ...empty, arm: 'arm' }, 5, 4);
    expect(value(low, 'attackSpeed')).toBeCloseTo(0.78);
    expect(value(high, 'attackSpeed')).toBeCloseTo(0.78);
    expect(value(low, 'extraAttackSpeedRatio')).toBeCloseTo(23);
    expect(value(high, 'extraAttackSpeedRatio')).toBeCloseTo(38);
    expect(value(stat(78, 'two-handed-sword', { ...empty, arm: 'arm' }, 6, 4), 'attackSpeed'))
      .toBeCloseTo(0.805);
    expect(value(low, 'attackPower')).toBeCloseTo(100 * (1 + 0.15 * 0.23));
    expect(value(high, 'attackPower')).toBeCloseTo(100 * (1 + 0.15 * 0.38));
    const trial = stat(78, 'two-handed-sword', { ...empty, arm: 'late-arm' }, 5, 4);
    expect(value(trial, 'attackSpeed')).toBe(value(high, 'attackSpeed'));
    expect(value(trial, 'attackPower')).toBeCloseTo(100 * (1 + 0.15 * 0.58));
    expect(summarizeLumiStats(trial, high).find((row) => row.key === 'attackPower')?.tokens[0])
      .toMatchObject({ delta: '+3', direction: 'up' });
    const example = { ...data, characters: data.characters.map((entry) => entry.id === 'official:character:78'
      ? { ...entry, weaponMasteryBonuses: mastery('two-handed-sword', 0.1) } : entry),
    equipment: data.equipment.map((entry) => entry.id === 'arm'
      ? { ...entry, numericStats: { ...entry.numericStats, attackSpeedRatio: 0.2 } } : entry) };
    const exampleRows = calculateLumiStats(example, 'official:character:78', 'two-handed-sword',
      { ...empty, arm: 'arm' }, 5, 1);
    expect(value(exampleRows, 'attackPower')).toBeCloseTo(104.5);
    expect(value(exampleRows, 'attackSpeed')).toBeCloseTo(0.78);
  });
});
