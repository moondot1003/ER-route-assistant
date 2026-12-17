import { emptyEpicEquipmentSelection } from './equipmentSelection';
import type { EpicEquipmentSelection, EquipmentSelection, TraitGroup } from './models';
import type { WeaponTypeId } from './weaponTypes';

export interface SelectionState {
  characterId: string;
  weaponTypeId: WeaponTypeId | null;
  equipment: EpicEquipmentSelection;
  tacticalSkillId: number | null;
  traits: TraitSelection;
  lateEquipment: EquipmentSelection[];
}

export type TraitSlot = 'core' | 'primarySub1' | 'primarySub2' | 'secondarySub1' | 'secondarySub2';
export type TraitSelection = Record<TraitSlot, number | null> & {
  primaryGroup: TraitGroup | null;
  secondaryGroup: TraitGroup | null;
};

export function emptyTraitSelection(): TraitSelection {
  return { primaryGroup: null, core: null, primarySub1: null, primarySub2: null,
    secondaryGroup: null, secondarySub1: null, secondarySub2: null };
}

export function emptySelectionState(): SelectionState {
  return { characterId: '', weaponTypeId: null, equipment: emptyEpicEquipmentSelection(),
    tacticalSkillId: null, traits: emptyTraitSelection(), lateEquipment: [emptyEpicEquipmentSelection()] };
}

export function resetSurvivorSelection(): SelectionState {
  return emptySelectionState();
}

export function resetEquipmentSelection(state: SelectionState): SelectionState {
  return { ...state, equipment: emptyEpicEquipmentSelection() };
}

export function changeCharacterSelection(state: SelectionState, characterId: string): SelectionState {
  return state.characterId === characterId ? state
    : { ...state, characterId, weaponTypeId: null, equipment: emptyEpicEquipmentSelection() };
}

export function changeWeaponSelection(state: SelectionState, weaponTypeId: WeaponTypeId | null): SelectionState {
  return state.weaponTypeId === weaponTypeId ? state
    : { ...state, weaponTypeId, equipment: emptyEpicEquipmentSelection() };
}
