import { describe, expect, it } from 'vitest';
import { localSnapshot } from '../data/localSnapshot';
import type { GameData } from './models';
import { emptyEpicEquipmentSelection } from './equipmentSelection';
import { previewLumiEquipment, startLumiDraft } from './lumiBuild';
import { emptySelectionState } from './selectionState';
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
    expect(line(rows, 'hpRegen').knownSum).toBeNull();
    expect(line(rows, 'maxHp').knownSum).toBe(940 + 95 * 4 + 16 * 5);
    expect(line(rows, 'attackPower').knownSum).toBeCloseTo(36 + 4.7 * 4 + 10);
  });

  it('applies Hyunwoo base, growth, and confirmed equipment ratios once per 0.5 seconds', () => {
    const baseItem = (id: string, slot: 'weapon' | 'chest' | 'head' | 'arm' | 'leg', ratio = 0) => ({
      id, name: id, rarity: 'epic' as const, slot, ...(slot === 'weapon' ? { weaponTypeId: 'glove' as const } : {}),
      numericStats: { ...zeros, hpRegenRatio: ratio },
    });
    const hyunwoo: GameData = { ...official,
      characters: [{ ...official.characters[0], id: 'official:character:7', name: '현우',
        baseStats: { ...official.characters[0].baseStats, hpRegen: 1.8 },
        levelGrowthStats: { ...official.characters[0].levelGrowthStats, hpRegen: 0.09 } }],
      equipment: [baseItem('weapon', 'weapon'), baseItem('chest', 'chest'), baseItem('head', 'head'),
        baseItem('arm', 'arm'), baseItem('leg', 'leg'),
        { ...baseItem('official:item:204402', 'leg', 0.25), name: '경량화 부츠' },
        { ...baseItem('official:item:202417', 'chest', 0.6), name: 'EOD 슈트' },
        { ...baseItem('official:item:204409', 'leg', 0.5), name: 'EOD 부츠', rarity: 'legendary' as const }],
    };
    const hero = { weapon: 'weapon', chest: 'chest', head: 'head', arm: 'arm', leg: 'leg' };
    const value = (selected: typeof hero | ReturnType<typeof emptyEpicEquipmentSelection>, level: number, mastery = 1) =>
      line(calculateLumiStats(hyunwoo, 'official:character:7', 'glove', selected, level, mastery), 'hpRegen').knownSum;
    for (const [level, expected] of [[1, 1.8], [10, 2.61], [20, 3.51]]) {
      expect(value(emptyEpicEquipmentSelection(), level)).toBeCloseTo(expected);
      expect(value(hero, level)).toBeCloseTo(expected);
    }
    const lightBoots = { ...hero, leg: 'official:item:204402' };
    expect(value(lightBoots, 10)).toBeCloseTo(2.61 * 1.25);
    expect(value(lightBoots, 10, 20)).toBeCloseTo(2.61 * 1.25);
    expect(value({ ...lightBoots, chest: 'official:item:202417' }, 10)).toBeCloseTo(2.61 * 1.85);
    expect(value(hero, 10)).toBeCloseTo(2.61);

    const selection = { ...emptySelectionState(), characterId: 'official:character:7',
      weaponTypeId: 'glove' as const, equipment: lightBoots };
    const draft = startLumiDraft(selection);
    const selectedLate = { ...draft, lateTrial: { ...draft.lateTrial, leg: 'official:item:204409' },
      lateEnabled: { ...draft.lateEnabled, leg: true } };
    expect(value(previewLumiEquipment(draft, hyunwoo), 10)).toBeCloseTo(2.61 * 1.25);
    expect(value(previewLumiEquipment(selectedLate, hyunwoo), 10)).toBeCloseTo(2.61 * 1.5);
    expect(value(previewLumiEquipment({ ...selectedLate,
      lateEnabled: { ...selectedLate.lateEnabled, leg: false } }, hyunwoo), 10)).toBeCloseTo(2.61 * 1.25);
  });

  it('uses the same ratio branch for all 13 confirmed selectable equipment ratios, without inventing missing inputs', () => {
    const ratios = [
      [102407, 0.75, 'weapon'], [104402, 0.5, 'weapon'], [110410, 0.6, 'weapon'],
      [201531, 0.6, 'head'], [201532, 1, 'head'],
      [202408, 1, 'chest'], [202417, 0.6, 'chest'], [202502, 1, 'chest'],
      [204303, 0.5, 'leg'], [204402, 0.25, 'leg'], [204409, 0.5, 'leg'],
      [204411, 0.25, 'leg'], [204503, 0.25, 'leg'],
    ] as const;
    for (const [code, ratio, slot] of ratios) {
      const id = `official:item:${code}`;
      const fixture: GameData = { ...official, equipment: [{ id, name: id, rarity: 'epic',
        slot, numericStats: { ...zeros, hpRegenRatio: ratio } }] };
      const rows = calculateLumiStats(fixture, 'jackie', 'glove',
        { ...emptyEpicEquipmentSelection(), [slot]: id }, 10, 1);
      expect(line(rows, 'hpRegen').knownSum, id).toBeCloseTo((1.28 + 0.077 * 9) * (1 + ratio));
      expect(line(rows, 'hpRegen').note, id).toBeUndefined();
    }
    const missing = { ...official, equipment: [{ id: 'missing', name: '미확인', rarity: 'epic' as const,
      slot: 'leg' as const, numericStats: { ...zeros, hpRegenRatio: undefined } }] };
    expect(line(calculateLumiStats(missing, 'jackie', 'glove',
      { ...emptyEpicEquipmentSelection(), leg: 'missing' }, 10, 1), 'hpRegen').knownSum).toBeNull();
    const missingFixed = { ...official, equipment: [{ id: 'missing-fixed', name: '고정값 미확인',
      rarity: 'epic' as const, slot: 'leg' as const,
      numericStats: { ...zeros, hpRegen: undefined } }] };
    expect(line(calculateLumiStats(missingFixed, 'jackie', 'glove',
      { ...emptyEpicEquipmentSelection(), leg: 'missing-fixed' }, 10, 1), 'hpRegen').knownSum).toBeNull();
    const missingGrowth = { ...official, characters: official.characters.map((character) => ({ ...character,
      levelGrowthStats: { attackPower: 4.7 } })) };
    expect(line(calculateLumiStats(missingGrowth, 'jackie', 'glove',
      emptyEpicEquipmentSelection(), 10, 1), 'hpRegen').knownSum).toBeNull();
  });
});
