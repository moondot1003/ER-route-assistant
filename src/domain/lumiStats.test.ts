import { describe, expect, it } from 'vitest';
import { localSnapshot } from '../data/localSnapshot';
import type { GameData } from './models';
import { emptyEpicEquipmentSelection } from './equipmentSelection';
import { calculateLumiStats } from './lumiStats';
import { summarizeLumiStats } from './lumiStatSummary';

const zeros = { attackPower: 0, attackPowerByLv: 0, defense: 0, defenseByLv: 0, maxHp: 0, maxHpByLv: 0,
  hpRegen: 0, hpRegenRatio: 0, skillAmp: 0, skillAmpByLevel: 0, skillAmpRatio: 0,
  moveSpeed: 0, moveSpeedRatio: 0, attackSpeedRatio: 0, criticalStrikeChance: 0,
  cooldownReduction: 0, penetrationDefense: 0, penetrationDefenseRatio: 0 };

const official: GameData = { ...localSnapshot,
  metadata: { ...localSnapshot.metadata, source: 'official-api' },
  characters: [{ id: 'jackie', name: '재키', supportedWeaponTypes: ['glove'],
    baseStats: { attackPower: 36, defense: 50, maxHp: 940, hpRegen: 1.28, attackSpeed: 0.1,
      attackSpeedRatio: 0, attackSpeedLimit: 2.5, attackSpeedMin: 0, moveSpeed: 3.5, skillAmp: 0 },
    levelGrowthStats: { attackPower: 4.7, defense: 3, maxHp: 95, hpRegen: 0.077,
      attackSpeed: 0, attackSpeedRatio: 0, moveSpeed: 0, skillAmp: 0 },
    weaponMasteryBonuses: [{ weaponTypeId: 'glove', uniformSections: true,
      perLevel: { attackSpeedRatio: 0.034, skillAmpRatio: 0.046 } }] }],
  weaponTypes: [{ id: 'glove', en: 'Glove', ko: '글러브', baseAttackSpeed: 0.63 }],
  equipment: [
    { id: 'weapon', name: '시험 무기', rarity: 'epic', slot: 'weapon', weaponTypeId: 'glove',
      numericStats: { ...zeros, attackPower: 10, attackSpeedRatio: 0.15, criticalStrikeChance: 0.2 } },
    { id: 'chest', name: '성장 옷', rarity: 'epic', slot: 'chest',
      numericStats: { ...zeros, skillAmp: 24, skillAmpByLevel: 5, maxHpByLv: 16, defense: 20 } },
  ],
};

const equipment = { ...emptyEpicEquipmentSelection(), weapon: 'weapon', chest: 'chest' };
const line = (rows: ReturnType<typeof calculateLumiStats>, key: string) => rows.find((row) => row.key === key)!;

describe('LUMI stat breakdown', () => {
  it('uses character growth at level minus one and the actual clothing per-level fields once', () => {
    const first = calculateLumiStats(official, 'jackie', 'glove', equipment, 1, 1);
    const tenth = calculateLumiStats(official, 'jackie', 'glove', equipment, 10, 1);
    expect(line(first, 'attackPower').knownSum).toBe(46);
    expect(line(tenth, 'attackPower').knownSum).toBeCloseTo(88.3);
    expect(line(first, 'skillAmp').knownSum).toBe(29);
    expect(line(tenth, 'skillAmp').knownSum).toBe(74);
    expect(line(tenth, 'maxHp').knownSum).toBe(940 + 95 * 9 + 16 * 10);
    expect(line(tenth, 'maxHp').parts.filter((part) => part.label === '옷 레벨 성장')).toEqual([
      { label: '옷 레벨 성장', value: 160, unit: '' },
    ]);
  });

  it('changes mastery contribution independently without mixing percent and flat stats', () => {
    const low = calculateLumiStats(official, 'jackie', 'glove', equipment, 10, 1);
    const high = calculateLumiStats(official, 'jackie', 'glove', equipment, 10, 20);
    expect(line(low, 'attackPower').knownSum).toBe(line(high, 'attackPower').knownSum);
    expect(line(high, 'attackSpeed').knownSum).toBeCloseTo(0.73 * (1 + 0.15 + 0.68));
    expect(line(high, 'attackSpeed').parts.find((part) => part.label === '무기 숙련도 증가')?.value).toBeCloseTo(68);
    expect(line(high, 'skillAmp').knownSum).toBe(74);
    expect(line(high, 'skillAmp').note).toBeUndefined();
    expect(line(high, 'skillAmpMasteryRatio').knownSum).toBeCloseTo(92);
    expect(summarizeLumiStats(high).find((row) => row.key === 'skillAmp')?.tokens).toEqual([{ text: '74' }]);
    expect(line(high, 'criticalStrikeChance').knownSum).toBe(20);
  });

  it('combines the confirmed attack-speed inputs and applies the character cap', () => {
    for (const [level, expected] of [[1, 3.4], [4, 13.6], [20, 68]]) {
      const rows = calculateLumiStats(official, 'jackie', 'glove', equipment, 5, level);
      expect(line(rows, 'attackSpeed').parts.find((part) => part.label === '무기 숙련도 증가')?.value)
        .toBeCloseTo(expected);
      expect(line(rows, 'attackSpeed').knownSum).toBeCloseTo(0.73 * (1 + 0.15 + expected / 100));
    }
    const withWeapon = calculateLumiStats(official, 'jackie', 'glove', equipment, 5, 4);
    const withoutWeapon = calculateLumiStats(official, 'jackie', 'glove', { ...equipment, weapon: null }, 5, 4);
    expect(line(withWeapon, 'attackSpeed').parts.find((part) => part.label === '장비 증가')?.value).toBeCloseTo(15);
    expect(line(withoutWeapon, 'attackSpeed').parts.find((part) => part.label === '장비 증가')?.value).toBe(0);
    expect(line(withoutWeapon, 'attackSpeed').parts.find((part) => part.label === '무기 숙련도 증가')?.value)
      .toBeCloseTo(13.6);
  });

  it('does not invent missing local snapshot stats', () => {
    const rows = calculateLumiStats(localSnapshot, localSnapshot.characters[0].id, 'glove',
      emptyEpicEquipmentSelection(), 20, 20);
    expect(line(rows, 'attackPower').knownSum).toBeNull();
    expect(line(rows, 'attackSpeed').knownSum).toBeNull();
  });
  it('distinguishes a missing mastery row from a known absent bonus', () => {
    const noOptions = { ...official, characters: official.characters.map((character) => ({ ...character,
      weaponMasteryBonuses: [{ weaponTypeId: 'glove' as const, uniformSections: true, perLevel: {} }] })) };
    const unknown = calculateLumiStats(noOptions, 'jackie', 'glove', equipment, 5, 4);
    expect(line(unknown, 'attackSpeed').parts.find((part) => part.label === '무기 숙련도 증가')?.value).toBeNull();
    expect(line(unknown, 'maxHp').knownSum).toBe(940 + 95 * 4 + 16 * 5);
    const known = calculateLumiStats(official, 'jackie', 'glove', equipment, 5, 4);
    expect(line(known, 'attackPower').parts.find((part) => part.label === '무기 숙련도')?.value).toBe(0);
  });

  it('keeps zero distinct from a missing optional field and evaluates unrelated stats independently', () => {
    const incomplete = { ...official, equipment: official.equipment.map((item) => item.id === 'weapon'
      ? { ...item, numericStats: { ...item.numericStats, hpRegenRatio: undefined } } : item) };
    const rows = calculateLumiStats(incomplete, 'jackie', 'glove', equipment, 5, 4);
    expect(line(rows, 'hpRegen').note).toBe('장비 체력 재생 증가율 입력 미확인');
    expect(line(rows, 'maxHp').knownSum).toBe(940 + 95 * 4 + 16 * 5);
    expect(line(rows, 'attackPower').knownSum).toBeCloseTo(36 + 4.7 * 4 + 10);
  });
});
