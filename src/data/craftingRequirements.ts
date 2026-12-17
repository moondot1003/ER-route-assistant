import { calculateBasicMaterials, type BasicMaterialRequirement, type CraftingCalculation, type ItemQuantity } from '../domain/craftingCalculator';
import { equipmentSlots } from '../domain/equipmentSelection';
import type { EpicEquipmentSelection, GameData } from '../domain/models';
import type { WeaponTypeId } from '../domain/weaponTypes';
import { localSnapshot } from './localSnapshot';

export function startingInventoryForWeapon(weaponTypeId: WeaponTypeId | null, data: GameData = localSnapshot,
  characterId?: string): ItemQuantity[] {
  const startingEquipmentReference = data.startingInventory;
  const weaponId = weaponTypeId === null ? null
    : startingEquipmentReference.commonWeaponByType[weaponTypeId as keyof typeof startingEquipmentReference.commonWeaponByType];
  const passiveWeapon = characterId && data.equipment.some((item) => item.slot === 'weapon' &&
    item.weaponTypeId === weaponTypeId && item.usage?.ownerCharacterId === characterId && item.usage.providedByPassive);
  if (weaponTypeId !== null && !weaponId && !passiveWeapon) throw new Error(`시작 장비 대응표에 없는 무기 유형: ${weaponTypeId}`);
  return [...(weaponId ? [weaponId] : []), startingEquipmentReference.shirtItemId, startingEquipmentReference.sneakersItemId]
    .map((itemId) => ({ itemId, quantity: 1 }));
}

/** Production adapter for the selected equipment IDs; each call is independent of UI state. */
export function calculateSelectedEquipmentMaterials(
  selection: EpicEquipmentSelection,
  weaponTypeId: WeaponTypeId | null,
  data: GameData = localSnapshot,
  characterId?: string,
): CraftingCalculation {
  const targets = equipmentSlots.flatMap((slot) => {
    const itemId = selection[slot];
    if (!itemId) return [];
    const equipment = data.equipment.find((item) => item.id === itemId);
    if (!equipment || equipment.rarity !== 'epic' || equipment.slot !== slot ||
      (slot === 'weapon' && equipment.weaponTypeId !== weaponTypeId)) {
      throw new Error(`선택한 장비가 현재 부위·무기 유형과 맞지 않습니다: ${itemId}`);
    }
    if (equipment.usage) {
      if (equipment.usage.ownerCharacterId !== characterId) throw new Error(`전용 장비를 사용할 수 없는 실험체입니다: ${itemId}`);
      if (!equipment.usage.countsForCrafting) return [];
    }
    return [{ itemId, quantity: 1 }];
  });
  return calculateBasicMaterials(targets, data.items, data.recipes, startingInventoryForWeapon(weaponTypeId, data, characterId));
}

export type AcquisitionMethod = 'container' | 'field' | 'unknown';
export interface AcquiredMaterial extends BasicMaterialRequirement {
  acquisition: AcquisitionMethod;
  unitsPerAcquisition: number | null;
  droneAvailable: true;
  droneUnitsPerCall: number | null;
}

/** Pickup bundles and recipe outputQuantity are deliberately separate data. */
export function acquisitionForBasicMaterial(material: BasicMaterialRequirement): AcquiredMaterial {
  return acquisitionForBasicMaterialWithData(material, localSnapshot);
}

export function acquisitionForBasicMaterialWithData(material: BasicMaterialRequirement, data: GameData): AcquiredMaterial {
  const materialById = new Map(data.materials.map((entry) => [entry.id, entry]));
  const containerItemIds = new Set(data.regions.flatMap((region) => region.items.map((item) => item.itemId)));
  const catalogEntry = materialById.get(material.itemId);
  const acquisition: AcquisitionMethod = catalogEntry?.acquisition === 'field' ? 'field'
    : containerItemIds.has(material.itemId) || catalogEntry?.acquisition === 'container' ? 'container'
      : 'unknown';
  const unitsPerAcquisition = acquisition === 'field' ? data.acquisitionUnits.byItemId.get(material.itemId) ?? data.acquisitionUnits.fieldDefault
    : acquisition === 'container' ? data.acquisitionUnits.byItemId.get(material.itemId) ?? data.acquisitionUnits.containerDefault
      : null;
  // The local snapshot treats all known basic items as drone eligible at pickup bundle size.
  const droneUnitsPerCall = unitsPerAcquisition;
  return { ...material, acquisition, unitsPerAcquisition, droneAvailable: true, droneUnitsPerCall };
}
