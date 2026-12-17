import { emptyEpicEquipmentSelection, equipmentSlots } from './equipmentSelection';
import type { Equipment, EquipmentSelection, EquipmentSlot, TacticalSkill, Trait, TraitGroup } from './models';
import { equipmentForCharacter } from './specialEquipment';
import type { SelectionState, TraitSelection, TraitSlot } from './selectionState';
import type { WeaponTypeId } from './weaponTypes';

const traitTypeBySlot: Record<TraitSlot, Trait['type']> = {
  core: 'Core', primarySub1: 'Sub1', primarySub2: 'Sub2',
  secondarySub1: 'Sub1', secondarySub2: 'Sub2',
};
export const traitGroups: readonly { id: TraitGroup; name: string }[] = [
  { id: 'Havoc', name: '파괴' }, { id: 'Fortification', name: '저항' },
  { id: 'Chaos', name: '혼돈' }, { id: 'Support', name: '지원' },
];

export function traitOptions(available: readonly Trait[], group: TraitGroup | null, slot: TraitSlot): Trait[] {
  return group ? available.filter((trait) => trait.group === group && trait.type === traitTypeBySlot[slot]) : [];
}

export function reconcileTraitSelection(traits: TraitSelection): TraitSelection {
  if (traits.primaryGroup === null || traits.primaryGroup !== traits.secondaryGroup) return traits;
  return { ...traits, secondaryGroup: null, secondarySub1: null, secondarySub2: null };
}

export function selectTraitGroup(state: SelectionState, side: 'primary' | 'secondary', group: TraitGroup | null,
  available: readonly Trait[]): SelectionState {
  const reconciled = reconcileTraitSelection(state.traits);
  if (reconciled !== state.traits) state = { ...state, traits: reconciled };
  if (group !== null && (!traitGroups.some((entry) => entry.id === group) ||
    !available.some((trait) => trait.group === group))) return state;
  if (side === 'secondary' && group !== null && group === state.traits.primaryGroup) return state;
  const key = side === 'primary' ? 'primaryGroup' : 'secondaryGroup';
  if (state.traits[key] === group) return state;
  return { ...state, traits: { ...state.traits, [key]: group,
    ...(side === 'primary' ? { core: null, primarySub1: null, primarySub2: null }
      : { secondarySub1: null, secondarySub2: null }),
    ...(side === 'primary' && group !== null && group === state.traits.secondaryGroup
      ? { secondaryGroup: null, secondarySub1: null, secondarySub2: null } : {}) } };
}

export function selectTacticalSkill(state: SelectionState, id: number | null, available: readonly TacticalSkill[]): SelectionState {
  if (id !== null && !available.some((skill) => skill.id === id)) return state;
  return { ...state, tacticalSkillId: id };
}

export function selectTrait(state: SelectionState, slot: TraitSlot, id: number | null, available: readonly Trait[]): SelectionState {
  const reconciled = reconcileTraitSelection(state.traits);
  if (reconciled !== state.traits) state = { ...state, traits: reconciled };
  const group = slot.startsWith('secondary') ? state.traits.secondaryGroup : state.traits.primaryGroup;
  if (id !== null && !traitOptions(available, group, slot).some((trait) => trait.id === id)) return state;
  return { ...state, traits: { ...state.traits, [slot]: id } };
}

export function lateEquipmentOptions(equipment: readonly Equipment[], slot: EquipmentSlot,
  weaponTypeId: WeaponTypeId | null, characterId: string): Equipment[] {
  const available = characterId ? equipmentForCharacter(equipment, characterId, slot)
    : equipment.filter((item) => !item.usage?.ownerCharacterId);
  return available.filter((item) => item.slot === slot && ['legendary', 'mythic'].includes(item.rarity))
    .filter((item) => slot !== 'weapon' || (weaponTypeId !== null && item.weaponTypeId === weaponTypeId))
    .sort((a, b) => (a.rarity === b.rarity ? a.name.localeCompare(b.name, 'ko')
      : a.rarity === 'legendary' ? -1 : 1));
}

export function addLateEquipmentSet(sets: readonly EquipmentSelection[]): EquipmentSelection[] {
  return sets.length >= 5 ? [...sets] : [...sets, emptyEpicEquipmentSelection()];
}

export function removeLateEquipmentSet(sets: readonly EquipmentSelection[]): EquipmentSelection[] {
  return sets.length <= 1 ? [...sets] : sets.slice(0, -1);
}

export function selectLateEquipment(sets: readonly EquipmentSelection[], index: number, slot: EquipmentSlot,
  itemId: string | null, equipment: readonly Equipment[], weaponTypeId: WeaponTypeId | null,
  characterId: string): EquipmentSelection[] {
  if (!Number.isInteger(index) || index < 0 || index >= sets.length ||
    (itemId !== null && !lateEquipmentOptions(equipment, slot, weaponTypeId, characterId).some((item) => item.id === itemId))) return [...sets];
  return sets.map((set, at) => at === index ? { ...set, [slot]: itemId } : set);
}

export function reconcileLateEquipment(sets: readonly EquipmentSelection[], equipment: readonly Equipment[],
  weaponTypeId: WeaponTypeId | null, characterId: string): EquipmentSelection[] {
  return sets.map((set) => Object.fromEntries(equipmentSlots.map((slot) => {
    const allowed = lateEquipmentOptions(equipment, slot, weaponTypeId, characterId);
    return [slot, allowed.some((item) => item.id === set[slot]) ? set[slot] : null];
  })) as EquipmentSelection);
}
