import type { StatLine } from './lumiStats';

export type LumiStatKey = 'maxHp' | 'hpRegen' | 'defense' | 'cooldownReduction' | 'moveSpeed' |
  'attackPower' | 'skillAmp' | 'attackSpeed' | 'criticalStrikeChance' | 'penetrationDefense';
export interface StatToken { text: string; delta?: string; direction?: 'up' | 'down' }
export interface LumiStatDisplay { key: LumiStatKey; label: string; tokens: StatToken[] }

export const lumiStatColumns: readonly (readonly LumiStatKey[])[] = [
  ['maxHp', 'hpRegen', 'defense', 'cooldownReduction', 'moveSpeed'],
  ['attackPower', 'skillAmp', 'attackSpeed', 'criticalStrikeChance', 'penetrationDefense'],
];
const labels: Record<LumiStatKey, string> = {
  maxHp: '최대 체력', hpRegen: '체력 재생', defense: '방어력', cooldownReduction: '쿨타임 감소',
  moveSpeed: '이동 속도', attackPower: '공격력', skillAmp: '스킬 증폭', attackSpeed: '공격 속도',
  criticalStrikeChance: '치명타 확률', penetrationDefense: '방어력 관통',
};
const round = (value: number) => Math.round(value * 100) / 100;
export const formatLumiNumber = (value: number) => new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 }).format(round(value));
const number = formatLumiNumber;
const lineValue = (rows: readonly StatLine[], key: string): number | null => {
  const line = rows.find((entry) => entry.key === key);
  return line?.knownSum !== undefined && !line.note ? line.knownSum : null;
};
// Official 1.36 notes: movement speed is uncapped through 4.2, then gains 80% and 60% in successive ranges.
const cappedMoveSpeed = (value: number) => value < 0 ? 1 : value < 2 ? 1 + value / 2
  : value <= 4.2 ? value : value <= 5 ? 4.2 + (value - 4.2) * 0.8
    : 4.84 + (value - 5) * 0.6;
const values = (rows: readonly StatLine[], key: LumiStatKey): number[] | null => {
  if (key === 'moveSpeed') {
    const flat = lineValue(rows, 'moveSpeed');
    const ratio = lineValue(rows, 'moveSpeedRatio');
    // Equipment increases stack additively; transient slows and passive bonuses are outside this static build.
    return flat === null || ratio === null || ratio < 0 ? null : [cappedMoveSpeed(flat * (1 + ratio / 100))];
  }
  if (key === 'penetrationDefense') {
    const fixed = lineValue(rows, 'penetrationDefense');
    const ratio = lineValue(rows, 'penetrationDefenseRatio');
    return fixed === null || ratio === null ? null : [fixed, ratio];
  }
  const raw = lineValue(rows, key);
  if (raw === null) return null;
  if (key === 'cooldownReduction') return raw > -100 ? [raw, raw / (100 + raw) * 100] : null;
  return [raw];
};
const token = (value: number, suffix: string, baseline?: number, deltaSuffix = suffix): StatToken => {
  const difference = baseline === undefined ? 0 : round(value - baseline);
  return { text: `${number(value)}${suffix}`,
    ...(difference ? { delta: `${difference > 0 ? '+' : '−'}${number(Math.abs(difference))}${deltaSuffix}`,
      direction: difference > 0 ? 'up' as const : 'down' as const } : {}) };
};

/** Displays only complete, compatible sums. Unknown final combinations remain explicitly unknown. */
export function summarizeLumiStats(rows: readonly StatLine[], baseline?: readonly StatLine[]): LumiStatDisplay[] {
  return lumiStatColumns.flatMap((column) => column.map((key) => {
    const current = values(rows, key);
    const original = baseline ? values(baseline, key) : undefined;
    if (current === null) return { key, label: labels[key], tokens: [{ text: '계산 확인 필요' }] };
    const base = original ?? undefined;
    if (key === 'penetrationDefense') return { key, label: labels[key], tokens: [
      token(current[0], '', base?.[0]), { text: ' | ' }, token(current[1], '%', base?.[1], '%p'),
    ] };
    if (key === 'cooldownReduction') return { key, label: labels[key], tokens: [
      token(current[0], '', base?.[0]), { text: ' (' }, token(current[1], '%', base?.[1], '%p'), { text: ')' },
    ] };
    const suffix = key === 'criticalStrikeChance' ? '%' : '';
    return { key, label: labels[key], tokens: [token(current[0], suffix, base?.[0], suffix ? '%p' : '')] };
  }));
}
