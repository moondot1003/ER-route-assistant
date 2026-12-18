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

const data: GameData = { ...localSnapshot, metadata: { ...localSnapshot.metadata, source: 'official-api' },
  characters: [{ id: 'test', name: '시험체', supportedWeaponTypes: ['glove'],
    baseStats: { attackPower: 100, defense: 40, maxHp: 1000, hpRegen: 1, moveSpeed: 3.5, skillAmp: 0 },
    levelGrowthStats: { attackPower: 2, defense: 2, maxHp: 50, hpRegen: 0.1, moveSpeed: 0, skillAmp: 0 },
    weaponMasteryBonuses: [{ weaponTypeId: 'glove', uniformSections: true,
      perLevel: { attackSpeedRatio: 0 } }] }],
  equipment: [
    { id: 'base', name: '기준 무기', rarity: 'epic', slot: 'weapon', weaponTypeId: 'glove',
      numericStats: { ...zeros, attackPower: 10, penetrationDefense: 5, cooldownReduction: 100 } },
    { id: 'trial', name: '시험 무기', rarity: 'epic', slot: 'weapon', weaponTypeId: 'glove',
      numericStats: { ...zeros, attackPower: 2, penetrationDefenseRatio: 0.08, cooldownReduction: 50, maxHp: 160 } },
  ] };
const selected = (weapon: string) => ({ ...emptyEpicEquipmentSelection(), weapon });
const stats = (weapon: string, level: number) =>
  calculateLumiStats(data, 'test', 'glove', selected(weapon), level, 1);
const row = (rows: ReturnType<typeof summarizeLumiStats>, key: string) => rows.find((entry) => entry.key === key)!;

describe('compact LUMI comparison', () => {
  it('compares equipment at the same level and separates penetration components', () => {
    const baseline = stats('base', 10);
    const trial = stats('trial', 10);
    const result = summarizeLumiStats(trial, baseline);
    expect(row(result, 'maxHp').tokens[0]).toMatchObject({ text: '1,610', delta: '+160', direction: 'up' });
    expect(row(result, 'attackPower').tokens[0]).toMatchObject({ text: '120', delta: '−8', direction: 'down' });
    expect(row(result, 'penetrationDefense').tokens).toEqual([
      { text: '0', delta: '−5', direction: 'down' }, { text: ' | ' },
      { text: '8%', delta: '+8%p', direction: 'up' },
    ]);
    expect(row(result, 'cooldownReduction').tokens).toEqual([
      { text: '50', delta: '−50', direction: 'down' }, { text: ' (' },
      { text: '33.33%', delta: '−16.67%p', direction: 'down' }, { text: ')' },
    ]);
  });

  it('does not derive a delta from unknown final combinations', () => {
    const result = summarizeLumiStats(stats('trial', 10), stats('base', 10));
    expect(row(result, 'attackSpeed').tokens).toEqual([{ text: '계산 확인 필요' }]);
    expect(row(result, 'moveSpeed').tokens).toEqual([{ text: '3.5' }]);
    expect(summarizeLumiStats(stats('trial', 10)).find((entry) => entry.key === 'maxHp')?.tokens[0].delta)
      .toBeUndefined();
  });
  it('applies the published movement speed soft caps only to a verified flat input', () => {
    const rows = stats('base', 10).map((line) => line.key === 'moveSpeed'
      ? { ...line, knownSum: 4.8 } : line);
    expect(row(summarizeLumiStats(rows), 'moveSpeed').tokens).toEqual([{ text: '4.68' }]);
    const capped = rows.map((line) => line.key === 'moveSpeed' ? { ...line, knownSum: 6 } : line);
    expect(row(summarizeLumiStats(capped), 'moveSpeed').tokens).toEqual([{ text: '5.44' }]);
    const unknown = rows.map((line) => line.key === 'moveSpeed' ? { ...line, note: '비율 적용 미확인' } : line);
    expect(row(summarizeLumiStats(unknown), 'moveSpeed').tokens).toEqual([{ text: '계산 확인 필요' }]);
    const ratio = rows.map((line) => line.key === 'moveSpeed' ? { ...line, knownSum: 4 }
      : line.key === 'moveSpeedRatio' ? { ...line, knownSum: 50 } : line);
    expect(row(summarizeLumiStats(ratio), 'moveSpeed').tokens).toEqual([{ text: '5.44' }]);
    const unsupportedSlow = ratio.map((line) => line.key === 'moveSpeedRatio' ? { ...line, knownSum: -20 } : line);
    expect(row(summarizeLumiStats(unsupportedSlow), 'moveSpeed').tokens).toEqual([{ text: '계산 확인 필요' }]);
  });
});
