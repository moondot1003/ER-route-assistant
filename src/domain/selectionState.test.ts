import { describe, expect, it } from 'vitest';
import { emptyEpicEquipmentSelection } from './equipmentSelection';
import { changeCharacterSelection, changeWeaponSelection, emptySelectionState, resetEquipmentSelection, resetSurvivorSelection } from './selectionState';

const filled = {
  ...emptySelectionState(),
  characterId: 'mock-character-a', weaponTypeId: 'glove' as const,
  equipment: { ...emptyEpicEquipmentSelection(), weapon: 'weapon', chest: 'chest' },
};

describe('selection resets', () => {
  it('starts without a survivor or weapon and resets all selection fields', () => {
    expect(emptySelectionState()).toMatchObject({ characterId: '', weaponTypeId: null, equipment: emptyEpicEquipmentSelection(),
      tacticalSkillId: null, traits: { core: null }, lateEquipment: [emptyEpicEquipmentSelection()] });
    expect(resetSurvivorSelection()).toEqual(emptySelectionState());
    expect(changeCharacterSelection(filled, '')).toMatchObject({ ...filled,
      characterId: '', weaponTypeId: null, equipment: emptyEpicEquipmentSelection() });
  });

  it('clears only equipment for the equipment reset', () => {
    expect(resetEquipmentSelection(filled)).toEqual({ ...filled, equipment: emptyEpicEquipmentSelection() });
  });

  it('resets equipment on real context changes and preserves it on duplicate selection', () => {
    expect(changeCharacterSelection(filled, filled.characterId)).toBe(filled);
    expect(changeWeaponSelection(filled, filled.weaponTypeId)).toBe(filled);
    expect(changeCharacterSelection(filled, 'mock-character-b')).toEqual({ ...filled,
      characterId: 'mock-character-b', weaponTypeId: null, equipment: emptyEpicEquipmentSelection() });
    expect(changeWeaponSelection(filled, null).equipment).toEqual(emptyEpicEquipmentSelection());
  });
});
