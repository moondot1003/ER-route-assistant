import type { EpicEquipmentSelection, Equipment, EquipmentSlot } from './models';
import type { WeaponTypeId } from './weaponTypes';
import { equipmentForCharacter } from './specialEquipment';

export const equipmentSlots: EquipmentSlot[] = ['weapon', 'chest', 'head', 'arm', 'leg'];

export const equipmentSlotLabels: Record<EquipmentSlot, string> = {
  weapon: '무기', chest: '옷', head: '머리', arm: '팔/장식', leg: '다리',
};

export function emptyEpicEquipmentSelection(): EpicEquipmentSelection {
  return { weapon: null, chest: null, head: null, arm: null, leg: null };
}

export function epicEquipmentOptions(
  equipment: readonly Equipment[],
  slot: EquipmentSlot,
  weaponTypeId: WeaponTypeId | null,
  characterId?: string,
): Equipment[] {
  return (characterId ? equipmentForCharacter(equipment, characterId, slot) : equipment.filter((item) => !item.usage?.ownerCharacterId))
    .filter((item) => item.rarity === 'epic' && item.slot === slot)
    .filter((item) => slot !== 'weapon' || (weaponTypeId !== null && item.weaponTypeId === weaponTypeId))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

export function resetEpicEquipmentOnContextChange(
  selection: EpicEquipmentSelection,
  previousValue: string | null,
  nextValue: string,
): EpicEquipmentSelection {
  return previousValue === nextValue ? selection : emptyEpicEquipmentSelection();
}

export function selectEpicEquipment(
  selection: EpicEquipmentSelection,
  slot: EquipmentSlot,
  itemId: string | null,
  weaponTypeId: WeaponTypeId | null,
  equipment: readonly Equipment[],
  characterId?: string,
): EpicEquipmentSelection {
  const selected = equipment.find((item) => item.id === selection[slot]);
  if (selected?.usage?.ownerCharacterId === characterId && selected?.usage?.lockedSlot && itemId === null) return selection;
  const fixed = characterId && equipment.find((item) => item.slot === slot && item.usage?.ownerCharacterId === characterId && item.usage.autoSelect && item.usage.lockedSlot);
  if (fixed && itemId !== fixed.id) return selection;
  if (itemId !== null && !epicEquipmentOptions(equipment, slot, weaponTypeId, characterId).some((item) => item.id === itemId)) {
    return selection;
  }
  return { ...selection, [slot]: itemId };
}
