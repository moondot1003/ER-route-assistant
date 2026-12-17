import type { Equipment, EquipmentSlot, EpicEquipmentSelection, GameData } from './models';

export function equipmentForCharacter(equipment: readonly Equipment[], characterId: string, slot: EquipmentSlot): Equipment[] {
  const owned = equipment.filter((item) => item.slot === slot && item.usage?.ownerCharacterId === characterId);
  const fixed = owned.find((item) => item.usage?.autoSelect && item.usage.lockedSlot);
  if (fixed) return [fixed];
  const passiveVariants = owned.filter((item) => item.usage?.variantGroup);
  if (passiveVariants.length && slot === 'weapon') return passiveVariants;
  return equipment.filter((item) => item.slot === slot && !item.usage?.ownerCharacterId);
}

export function fixedEquipmentForCharacter(data: GameData, characterId: string): Partial<EpicEquipmentSelection> {
  return Object.fromEntries(data.equipment.filter((item) => item.usage?.ownerCharacterId === characterId && item.usage.autoSelect)
    .map((item) => [item.slot, item.id]));
}

export function applyCharacterEquipmentRules(
  equipment: EpicEquipmentSelection, data: GameData, characterId: string,
): EpicEquipmentSelection {
  const next = { ...equipment };
  for (const slot of ['weapon', 'chest', 'head', 'arm', 'leg'] as const) {
    const selected = data.equipment.find((item) => item.id === next[slot]);
    if (selected && !equipmentForCharacter(data.equipment, characterId, slot).some((item) => item.id === selected.id)) next[slot] = null;
  }
  return { ...next, ...fixedEquipmentForCharacter(data, characterId) };
}

export function resetChangeableEquipment(
  equipment: EpicEquipmentSelection, data: GameData, characterId: string,
): EpicEquipmentSelection {
  const empty: EpicEquipmentSelection = { weapon: null, chest: null, head: null, arm: null, leg: null };
  for (const slot of ['weapon', 'chest', 'head', 'arm', 'leg'] as const) {
    const selected = data.equipment.find((item) => item.id === equipment[slot]);
    if (selected?.usage?.ownerCharacterId === characterId && selected.usage.lockedSlot) empty[slot] = selected.id;
  }
  return applyCharacterEquipmentRules(empty, data, characterId);
}
