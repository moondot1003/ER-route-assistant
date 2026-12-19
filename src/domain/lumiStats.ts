import { equipmentSlots } from './equipmentSelection';
import type { EquipmentSelection, GameData } from './models';
import type { WeaponTypeId } from './weaponTypes';

export interface StatPart { label: string; value: number | null; unit: string }
export interface StatLine {
  key: string;
  label: string;
  parts: StatPart[];
  /** Sum of compatible, verified components; never an in-game final stat. */
  knownSum: number | null;
  unit: string;
  note?: string;
}

const finite = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;
const sum = (parts: readonly StatPart[]): number | null => parts.every((part) => part.value !== null)
  ? parts.reduce((total, part) => total + (part.value ?? 0), 0) : null;
const part = (label: string, value: number | null, unit = ''): StatPart => ({ label, value, unit });
const officialCharacterCode = (id: string, official: boolean): number | null => {
  const match = official && /^official:character:(\d+)$/.exec(id);
  return match ? Number(match[1]) : null;
};
// Official 1.36 low-speed correction, applied before the character-specific limits.
const correctedAttackSpeed = (value: number): number => value < 0 ? 0.2
  : value < 0.4 ? value * 0.5 + 0.2 : value;

export function calculateLumiStats(data: GameData, characterId: string, weaponTypeId: WeaponTypeId | null,
  equipment: EquipmentSelection, characterLevel: number, masteryLevel: number): StatLine[] {
  const character = data.characters.find((entry) => entry.id === characterId);
  const selected = equipmentSlots.map((slot) => equipment[slot] ? data.equipment.find((item) => item.id === equipment[slot]) : null);
  const missingItem = equipmentSlots.some((slot, index) => equipment[slot] && !selected[index]);
  const official = data.metadata.source === 'official-api';
  const base = (field: string) => finite(character?.baseStats?.[field]);
  const growth = (field: string) => {
    const rate = finite(character?.levelGrowthStats?.[field]);
    return rate === null ? null : rate * (characterLevel - 1);
  };
  const item = (field: string) => {
    if (!official || missingItem) return null;
    const values = selected.filter((entry) => !!entry).map((entry) => finite(entry.numericStats?.[field]));
    return values.some((value) => value === null) ? null : values.reduce<number>((total, value) => total + value!, 0);
  };
  const clothing = (field: string) => {
    const chest = selected[equipmentSlots.indexOf('chest')];
    if (!official || missingItem) return null;
    if (!chest) return 0;
    const rate = finite(chest.numericStats?.[field]);
    return rate === null ? null : rate * characterLevel;
  };
  const mastery = character?.weaponMasteryBonuses?.find((entry) => entry.weaponTypeId === weaponTypeId);
  const masteryValue = (field: keyof NonNullable<typeof mastery>['perLevel']) => {
    if (!mastery?.uniformSections || Object.keys(mastery.perLevel).length === 0) return null;
    const rate = field in mastery.perLevel ? finite(mastery.perLevel[field]) : 0;
    return rate === null ? null : rate * masteryLevel;
  };
  const compatible = (key: string, label: string, field: string, unit = '', ratio = false,
    clothingField?: string, masteryField?: keyof NonNullable<typeof mastery>['perLevel']): StatLine => {
    const multiplier = ratio ? 100 : 1;
    const hasCharacterStat = ['attackPower', 'defense', 'maxHp', 'hpRegen', 'moveSpeed', 'skillAmp'].includes(field);
    const parts = [
      ...(hasCharacterStat ? [part('실험체 기본', base(field) === null ? null : base(field)! * multiplier, unit),
        part('실험체 성장', growth(field) === null ? null : growth(field)! * multiplier, unit)] : []),
      part('장비 고정', item(field) === null ? null : item(field)! * multiplier, unit),
      ...(clothingField ? [part('옷 레벨 성장', clothing(clothingField) === null ? null : clothing(clothingField)! * multiplier, unit)] : []),
      ...(masteryField ? [part('무기 숙련도', masteryValue(masteryField) === null ? null : masteryValue(masteryField)! * multiplier, unit)] : []),
    ];
    return { key, label, parts, knownSum: sum(parts), unit };
  };
  const attack = compatible('attackPower', '공격력', 'attackPower', '', false, 'attackPowerByLv', 'attackPower');
  const fixedPen = compatible('penetrationDefense', '고정 방어력 관통', 'penetrationDefense');
  const percentPen = compatible('penetrationDefenseRatio', '% 방어력 관통', 'penetrationDefenseRatio', '%', true);
  const attackSpeedParts = [part('실험체 원본', base('attackSpeed')),
    part('실험체 성장', growth('attackSpeed')),
    part('무기 유형 원본', finite(data.weaponTypes.find((type) => type.id === weaponTypeId)?.baseAttackSpeed)),
    part('실험체 증가율 원본', base('attackSpeedRatio') === null ? null : base('attackSpeedRatio')! * 100, '%'),
    part('실험체 증가율 성장', growth('attackSpeedRatio') === null ? null : growth('attackSpeedRatio')! * 100, '%'),
    part('장비 증가', item('attackSpeedRatio') === null ? null : item('attackSpeedRatio')! * 100, '%'),
    part('무기 숙련도 증가', masteryValue('attackSpeedRatio') === null ? null : masteryValue('attackSpeedRatio')! * 100, '%'),
    part('실험체 공격 속도 상한', base('attackSpeedLimit')),
    part('실험체 공격 속도 하한', base('attackSpeedMin'))];
  const code = officialCharacterCode(characterId, official);
  const [characterSpeed, speedGrowth, weaponSpeed, characterRatio, ratioGrowth, , ,
    speedLimit, speedMin] = attackSpeedParts.map((entry) => entry.value);
  // These are the percentage-point inputs used by the confirmed static formulas, never the base attack speed.
  const extraAttackSpeedParts = code === 57 ? attackSpeedParts.slice(5, 7) : attackSpeedParts.slice(3, 7);
  const extraAttackSpeedRatio: StatLine = { key: 'extraAttackSpeedRatio', label: '총 추가 공속 증가율',
    parts: extraAttackSpeedParts, knownSum: sum(extraAttackSpeedParts), unit: '%' };
  let finalAttackSpeed: number | null = null;
  let attackSpeedNote: string | undefined;
  if (code === 57) {
    // Martina's camera uses charge duration and interview/broadcast states, not a normal fire rate.
    attackSpeedNote = '마르티나의 공격 주기와 상태별 규칙 확인 필요';
    if (attack.knownSum !== null && extraAttackSpeedRatio.knownSum !== null &&
      characterRatio === 0 && ratioGrowth === 0) {
      // Official 1.22: each 1%p of additional attack speed grants 0.2% attack power.
      // Convert the pre-passive total once; the passive gain is not its own base.
      attack.parts.push(part('재생(P) 추가 공격력',
        attack.knownSum * 0.2 * (extraAttackSpeedRatio.knownSum / 100)));
      attack.knownSum = sum(attack.parts);
    } else {
      attack.knownSum = null;
      attack.note = '재생(P) 추가 공격 속도 입력 미확인';
    }
  } else if (code === 24 || code === 34) {
    // The live Character table explicitly locks both lower and upper limits to 0.66.
    if (speedLimit !== null && speedMin !== null && speedLimit === speedMin) finalAttackSpeed = speedLimit;
  } else if (code === 78) {
    // Hisui's passive ignores all additional attack-speed ratios. Level growth is passive-only,
    // absent from CharacterLevelUpStat.attackSpeed; official 1.37d sets it to 0.025/level.
    if (characterSpeed !== null && weaponSpeed !== null && speedGrowth !== null && speedGrowth === 0 &&
      speedLimit !== null && speedMin !== null) {
      finalAttackSpeed = Math.min(speedLimit, Math.max(speedMin,
        correctedAttackSpeed(characterSpeed + weaponSpeed + 0.025 * (characterLevel - 1))));
    }
    if (attack.knownSum !== null && extraAttackSpeedRatio.knownSum !== null) {
      // 1%p extra attack speed grants 0.15% of pre-conversion attack power once.
      // Do not feed this result back into its own conversion base.
      attack.parts.push(part('검의 기억(P) 추가 공격력',
        attack.knownSum * 0.15 * (extraAttackSpeedRatio.knownSum / 100)));
      attack.knownSum = sum(attack.parts);
    } else {
      attack.knownSum = null;
      attack.note = '검의 기억(P) 추가 공격 속도 입력 미확인';
    }
  } else if (attackSpeedParts.every((entry) => entry.value !== null) &&
    speedLimit! >= speedMin!) {
    const raw = (characterSpeed! + speedGrowth! + weaponSpeed!) *
      (1 + extraAttackSpeedRatio.knownSum! / 100);
    finalAttackSpeed = Math.min(speedLimit!, Math.max(speedMin!, correctedAttackSpeed(raw)));
  }
  const attackSpeed: StatLine = { key: 'attackSpeed', label: '공격 속도', parts: attackSpeedParts,
    knownSum: finalAttackSpeed, unit: '',
    ...(attackSpeedNote ? { note: attackSpeedNote } : {}) };
  const critical = compatible('criticalStrikeChance', '치명타 확률', 'criticalStrikeChance', '%', true);
  const skillAmp = compatible('skillAmp', '스킬 증폭', 'skillAmp', '', false, 'skillAmpByLevel');
  if (code === 24) skillAmp.note = '아델라 패시브 레벨별 공격 속도 치환 미적용';
  const skillRatio = masteryValue('skillAmpRatio');
  const itemSkillRatio = item('skillAmpRatio');
  if (itemSkillRatio === null) skillAmp.note = '장비 스킬 증폭률 입력 미확인';
  if (itemSkillRatio !== null && itemSkillRatio !== 0) {
    skillAmp.parts.push(part('장비 증폭률', itemSkillRatio * 100, '%'));
    skillAmp.note = '고정 스킬 증폭과 증폭률의 결합식 미확인';
  }
  const masterySkill: StatLine = { key: 'skillAmpMasteryRatio', label: '스킬 증폭률 (숙련도)',
    parts: [part('무기 숙련도', skillRatio === null ? null : skillRatio * 100, '%')],
    knownSum: skillRatio === null ? null : skillRatio * 100, unit: '%', note: '고정 스킬 증폭과 별개' };
  const defense = compatible('defense', '방어력', 'defense', '', false, 'defenseByLv');
  // Since 8.0 the API field is a raw CDR score, not a percent.
  const cooldown = compatible('cooldownReduction', '쿨타임 감소', 'cooldownReduction');
  const moveSpeed = compatible('moveSpeed', '이동 속도', 'moveSpeed');
  const hasEquipmentSlow = selected.some((entry) => {
    const ratio = finite(entry?.numericStats?.moveSpeedRatio);
    return ratio !== null && ratio < 0;
  });
  const moveRatio = hasEquipmentSlow ? null : item('moveSpeedRatio');
  const moveSpeedRatio: StatLine = { key: 'moveSpeedRatio', label: '이동 속도 증가율',
    parts: [part('장비 증가율', moveRatio === null ? null : moveRatio * 100, '%')],
    knownSum: moveRatio === null ? null : moveRatio * 100, unit: '%' };
  const maxHp = compatible('maxHp', '최대 체력', 'maxHp', '', false, 'maxHpByLv');
  const hpRegen = compatible('hpRegen', '체력 재생', 'hpRegen');
  const regenRatio = item('hpRegenRatio');
  hpRegen.parts.push(part('장비 체력 재생 증가율', regenRatio === null ? null : regenRatio * 100, '%'));
  // Character.hpRegen is the natural recovery per 0.5 seconds. Item ratios are decimal inputs.
  // Apply the user-confirmed combination once, without converting the time unit.
  hpRegen.knownSum = hpRegen.knownSum === null || regenRatio === null
    ? null : hpRegen.knownSum * (1 + regenRatio);
  if (regenRatio === null) hpRegen.note = '장비 체력 재생 증가율 입력 미확인';
  const basicRatio = masteryValue('basicAttackAmpRatio');
  const basicAttack: StatLine = { key: 'basicAttackAmpRatio', label: '기본 공격 증폭 (숙련도)',
    parts: [part('무기 숙련도', basicRatio === null ? null : basicRatio * 100, '%')],
    knownSum: basicRatio === null ? null : basicRatio * 100, unit: '%', note: '실제 피해량 계산은 포함하지 않음' };
  return [attack, fixedPen, percentPen, attackSpeed, extraAttackSpeedRatio, critical, skillAmp, defense, cooldown, moveSpeed,
    moveSpeedRatio, maxHp, hpRegen,
    basicAttack, masterySkill];
}
