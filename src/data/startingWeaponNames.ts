import type { WeaponTypeId } from '../domain/weaponTypes';

/** Curated starting weapon names, corroborated against weapon type guides.
 * Official item codes are resolved from the live API by exact name, type and grade.
 * VFArm uses Echion's passive and has no common starting weapon.
 */
export const startingWeaponNames: Partial<Record<WeaponTypeId, string>> = {
  glove: '목장갑', tonfa: '대나무', bat: '단봉', hammer: '망치', whip: '채찍',
  throw: '야구공', shuriken: '면도칼', bow: '양궁', crossbow: '석궁',
  pistol: '발터 PPK', 'assault-rifle': '페도로프 자동소총', 'sniper-rifle': '화승총',
  axe: '손도끼', dagger: '식칼', 'two-handed-sword': '녹슨 검', 'dual-swords': '쌍칼',
  spear: '단창', nunchaku: '쇠사슬', rapier: '바늘', guitar: '보급형 기타',
  camera: '렌즈', arcana: '유리구슬',
};
