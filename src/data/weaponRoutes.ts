import type { GameData, EquipmentSlot } from '../domain/models';
import type { SelectionState } from '../domain/selectionState';
import { emptySelectionState } from '../domain/selectionState';
import type { WeaponTypeId } from '../domain/weaponTypes';
import { applyCharacterEquipmentRules } from '../domain/specialEquipment';
import { calculateSelectedEquipmentMaterials } from './craftingRequirements';

/** Mastery codes from the official API reference; unsupported codes are rejected. */
const masteryWeaponType: Record<number, WeaponTypeId> = {
  1: 'glove', 2: 'tonfa', 3: 'bat', 4: 'whip', 5: 'throw', 6: 'shuriken',
  7: 'bow', 8: 'crossbow', 9: 'pistol', 10: 'assault-rifle', 11: 'sniper-rifle',
  13: 'hammer', 14: 'axe', 15: 'dagger', 16: 'two-handed-sword',
  18: 'dual-swords', 19: 'spear', 20: 'nunchaku', 21: 'rapier',
  22: 'guitar', 23: 'camera', 24: 'arcana', 25: 'vf-prosthetic',
};
const slots: readonly EquipmentSlot[] = ['weapon', 'chest', 'head', 'arm', 'leg'];

export interface OfficialWeaponRoute {
  id: number;
  title: string;
  characterCode: number;
  weaponType: number;
  weaponCodes: number[];
  paths: number[];
  remoteTransferItemCodes: number[];
  tacticalSkillGroupCode: number;
  traitCodes: number[];
  lateGameItemCodes: Record<string, number[]>;
  skillPath: string;
}

export interface ImportedWeaponRoute {
  id: number;
  title: string;
  selection: SelectionState;
  orderedRegionIds: string[];
  /** Names only: the API does not provide delivery quantities. */
  remoteTransferItems: { itemId: string; name: string }[];
  sourceRoute: OfficialWeaponRoute;
}

export function importOfficialWeaponRoute(route: OfficialWeaponRoute, data: GameData): ImportedWeaponRoute {
  if (data.metadata.source !== 'official-api') throw new Error('공식 게임 데이터가 필요합니다.');
  if (!Number.isSafeInteger(route.id) || route.id < 1 ||
    !Array.isArray(route.weaponCodes) || route.weaponCodes.length !== 5 ||
    !Array.isArray(route.paths) || route.paths.length === 0 ||
    !Array.isArray(route.remoteTransferItemCodes)) {
    throw new Error('루트 데이터 형식이 올바르지 않습니다.');
  }
  const characterId = `official:character:${route.characterCode}`;
  const character = data.characters.find((entry) => entry.id === characterId);
  const weaponTypeId = masteryWeaponType[route.weaponType];
  if (!character || !weaponTypeId || !character.supportedWeaponTypes.includes(weaponTypeId)) {
    throw new Error('현재 지원하지 않는 실험체 또는 무기 유형입니다.');
  }
  const equipment = Object.fromEntries(slots.map((slot, index) => {
    const itemId = `official:item:${route.weaponCodes[index]}`;
    const item = data.equipment.find((candidate) => candidate.id === itemId);
    if (!item || item.slot !== slot || item.rarity !== 'epic' ||
      (slot === 'weapon' && item.weaponTypeId !== weaponTypeId) ||
      (item.usage?.ownerCharacterId && item.usage.ownerCharacterId !== characterId)) {
      throw new Error(`현재 지원하지 않는 ${slot === 'weapon' ? '무기' : '장비'}가 포함된 루트입니다.`);
    }
    return [slot, itemId];
  })) as SelectionState['equipment'];
  const selection: SelectionState = { ...emptySelectionState(), characterId, weaponTypeId,
    equipment: applyCharacterEquipmentRules(equipment, data, characterId) };
  if (slots.some((slot) => selection.equipment[slot] !== equipment[slot])) {
    throw new Error('실험체 전용 장비 규칙과 맞지 않는 루트입니다.');
  }
  const regionByOfficialId = new Map([...data.metadata.officialIds.regions]
    .map(([localId, officialId]) => [Number(officialId), localId]));
  const orderedRegionIds = route.paths.map((code) => {
    const id = regionByOfficialId.get(code);
    if (!id || !data.regions.some((region) => region.id === id)) throw new Error('현재 지원하지 않는 지역이 포함된 루트입니다.');
    return id;
  });
  if (new Set(orderedRegionIds).size !== orderedRegionIds.length) throw new Error('중복 지역이 포함된 루트입니다.');
  const remoteTransferItems = route.remoteTransferItemCodes.map((code) => {
    const itemId = `official:item:${code}`;
    const item = data.materials.find((material) => material.id === itemId);
    if (!item) throw new Error('현재 지원하지 않는 드론 배송 아이템이 포함된 루트입니다.');
    return { itemId, name: item.name };
  });
  calculateSelectedEquipmentMaterials(selection.equipment, weaponTypeId, data, characterId);
  return { id: route.id, title: route.title, selection, orderedRegionIds, remoteTransferItems,
    sourceRoute: route };
}
