import { describe, expect, it } from 'vitest';
import type { Equipment, TacticalSkill, Trait } from './models';
import { addLateEquipmentSet, lateEquipmentOptions, reconcileLateEquipment, reconcileTraitSelection, removeLateEquipmentSet,
  selectLateEquipment, selectTacticalSkill, selectTrait, selectTraitGroup, traitOptions } from './buildSelections';
import { changeCharacterSelection, changeWeaponSelection, emptySelectionState, resetSurvivorSelection } from './selectionState';
import { calculateSelectedEquipmentMaterials } from '../data/craftingRequirements';

const skills: TacticalSkill[] = [{ id: 30, name: '전술 A' }, { id: 40, name: '전술 B' }];
const traits: Trait[] = [
  { id: 1, name: '핵심', group: 'Havoc', type: 'Core' },
  { id: 2, name: '주 보조', group: 'Havoc', type: 'Sub1' },
  { id: 3, name: '다른 보조', group: 'Chaos', type: 'Sub2' },
  { id: 4, name: '파괴 우', group: 'Havoc', type: 'Sub2' },
  { id: 5, name: '지원 좌', group: 'Support', type: 'Sub1' },
  { id: 6, name: '지원 우', group: 'Support', type: 'Sub2' },
];
const equipment: Equipment[] = [
  { id: 'glove-epic', name: '영웅 글러브', slot: 'weapon', rarity: 'epic', weaponTypeId: 'glove' },
  { id: 'glove-legend', name: '전설 글러브', slot: 'weapon', rarity: 'legendary', weaponTypeId: 'glove' },
  { id: 'glove-legend-first', name: '가 전설', slot: 'weapon', rarity: 'legendary', weaponTypeId: 'glove' },
  { id: 'glove-mythic', name: '가 초월', slot: 'weapon', rarity: 'mythic', weaponTypeId: 'glove' },
  { id: 'bow-legend', name: '전설 활', slot: 'weapon', rarity: 'legendary', weaponTypeId: 'bow' },
  { id: 'chest-common', name: '일반 옷', slot: 'chest', rarity: 'common' },
  { id: 'chest-mythic', name: '신화 옷', slot: 'chest', rarity: 'mythic' },
  { id: 'head-epic', name: '영웅 머리', slot: 'head', rarity: 'epic' },
  { id: 'head-legend', name: '전설 머리', slot: 'head', rarity: 'legendary' },
  { id: 'other-only', name: '다른 실험체 전용', slot: 'head', rarity: 'epic', usage: {
    ownerCharacterId: 'other', grantedAtStart: false, providedByPassive: true,
    autoSelect: true, lockedSlot: true, countsForCrafting: false,
  } },
];

describe('manual build selections', () => {
  it('selects, changes and clears a verified tactical skill and typed traits', () => {
    const initial = emptySelectionState();
    const tactical = selectTacticalSkill(initial, 30, skills);
    expect(tactical.tacticalSkillId).toBe(30);
    expect(selectTacticalSkill(tactical, 40, skills).tacticalSkillId).toBe(40);
    expect(selectTacticalSkill(tactical, 999, skills)).toBe(tactical);
    expect(selectTacticalSkill(tactical, null, skills).tacticalSkillId).toBeNull();
    expect(selectTrait(initial, 'core', 1, traits)).toBe(initial);
    const primary = selectTraitGroup(initial, 'primary', 'Havoc', traits);
    const core = selectTrait(primary, 'core', 1, traits);
    expect(core.traits.core).toBe(1);
    expect(selectTrait(core, 'primarySub1', 3, traits)).toBe(core);
    expect(selectTrait(core, 'primarySub2', 4, traits).traits.primarySub2).toBe(4);
    const secondary = selectTraitGroup(core, 'secondary', 'Support', traits);
    expect(selectTrait(secondary, 'secondarySub2', 3, traits)).toBe(secondary);
    const sub = selectTrait(secondary, 'secondarySub2', 6, traits);
    expect(sub.traits.secondarySub2).toBe(6);
    expect(selectTrait(sub, 'secondarySub2', null, traits).traits.secondarySub2).toBeNull();
  });

  it('filters all five slots by group and clears only the changed group selections', () => {
    expect(traitOptions(traits, 'Havoc', 'core').map((entry) => entry.id)).toEqual([1]);
    expect(traitOptions(traits, 'Havoc', 'primarySub1').map((entry) => entry.id)).toEqual([2]);
    expect(traitOptions(traits, 'Havoc', 'primarySub2').map((entry) => entry.id)).toEqual([4]);
    expect(traitOptions(traits, 'Support', 'secondarySub1').map((entry) => entry.id)).toEqual([5]);
    expect(traitOptions(traits, 'Support', 'secondarySub2').map((entry) => entry.id)).toEqual([6]);
    expect(traitOptions(traits, null, 'core')).toEqual([]);
    let state = selectTraitGroup(emptySelectionState(), 'primary', 'Havoc', traits);
    state = selectTrait(state, 'core', 1, traits);
    state = selectTrait(state, 'primarySub1', 2, traits);
    state = selectTrait(state, 'primarySub2', 4, traits);
    state = selectTraitGroup(state, 'secondary', 'Support', traits);
    state = selectTrait(state, 'secondarySub1', 5, traits);
    state = selectTrait(state, 'secondarySub2', 6, traits);
    const changed = selectTraitGroup(state, 'secondary', 'Chaos', traits);
    expect(changed.traits).toMatchObject({ primaryGroup: 'Havoc', core: 1, primarySub1: 2, primarySub2: 4,
      secondaryGroup: 'Chaos', secondarySub1: null, secondarySub2: null });
    expect(selectTrait(changed, 'secondarySub2', 6, traits)).toBe(changed);
    const clearedPrimary = selectTraitGroup(changed, 'primary', null, traits);
    expect(clearedPrimary.traits).toMatchObject({ primaryGroup: null, core: null, primarySub1: null,
      primarySub2: null, secondaryGroup: 'Chaos' });
    expect(selectTraitGroup(changed, 'secondary', 'Fortification', traits)).toBe(changed);
    expect(changeWeaponSelection(changeCharacterSelection(state, 'new-character'), 'bow').traits).toEqual(state.traits);
    expect(resetSurvivorSelection().traits).toEqual(emptySelectionState().traits);
  });

  it('rejects duplicate groups and clears only the secondary side when primary takes its group', () => {
    let state = selectTraitGroup(emptySelectionState(), 'primary', 'Havoc', traits);
    state = selectTrait(state, 'core', 1, traits);
    state = selectTraitGroup(state, 'secondary', 'Support', traits);
    state = selectTrait(state, 'secondarySub1', 5, traits);
    expect(selectTraitGroup(state, 'secondary', 'Havoc', traits)).toBe(state);
    const samePrimary = selectTraitGroup(state, 'primary', 'Support', traits);
    expect(samePrimary.traits).toMatchObject({ primaryGroup: 'Support', core: null,
      secondaryGroup: null, secondarySub1: null, secondarySub2: null });
    const unrelated = selectTraitGroup(state, 'primary', 'Chaos', traits);
    expect(unrelated.traits).toMatchObject({ primaryGroup: 'Chaos', core: null,
      secondaryGroup: 'Support', secondarySub1: 5 });
    const invalid = { ...state.traits, secondaryGroup: 'Havoc' as const, secondarySub1: 5 };
    expect(reconcileTraitSelection(invalid)).toMatchObject({ primaryGroup: 'Havoc', secondaryGroup: null,
      core: 1, secondarySub1: null });
    expect(selectTrait({ ...state, traits: invalid }, 'secondarySub1', 5, traits).traits.secondaryGroup).toBeNull();
  });

  it('filters late items by slot, rarity, weapon type and character ownership', () => {
    expect(lateEquipmentOptions(equipment, 'weapon', 'glove', 'current').map((item) => item.id))
      .toEqual(['glove-legend-first', 'glove-legend', 'glove-mythic']);
    expect(lateEquipmentOptions(equipment, 'weapon', null, 'current')).toEqual([]);
    expect(lateEquipmentOptions(equipment, 'head', 'glove', 'current').map((item) => item.id))
      .toEqual(['head-legend']);
    expect(lateEquipmentOptions(equipment, 'chest', 'glove', 'current').map((item) => item.id))
      .toEqual(['chest-mythic']);
    expect(selectLateEquipment(emptySelectionState().lateEquipment, 0, 'weapon', 'glove-epic',
      equipment, 'glove', 'current')[0].weapon).toBeNull();
  });

  it('keeps one to five independent sets and preserves remaining choices', () => {
    const initial = emptySelectionState().lateEquipment;
    expect(removeLateEquipmentSet(initial)).toHaveLength(1);
    const first = selectLateEquipment(initial, 0, 'chest', 'chest-mythic', equipment, 'glove', 'current');
    const second = addLateEquipmentSet(first);
    const chosen = selectLateEquipment(second, 1, 'weapon', 'glove-legend', equipment, 'glove', 'current');
    expect(chosen[0].chest).toBe('chest-mythic');
    expect(chosen[1].weapon).toBe('glove-legend');
    expect(selectLateEquipment(chosen, 1, 'weapon', 'bow-legend', equipment, 'glove', 'current')).toEqual(chosen);
    expect(removeLateEquipmentSet(chosen)).toEqual(first);
    const five = [initial[0], initial[0], initial[0], initial[0], initial[0]];
    expect(addLateEquipmentSet(five)).toHaveLength(5);
    expect(removeLateEquipmentSet(five)).toHaveLength(4);
  });

  it('clears incompatible late weapons after context changes but keeps compatible armor', () => {
    const initial = emptySelectionState().lateEquipment;
    const withWeapon = selectLateEquipment(initial, 0, 'weapon', 'glove-legend', equipment, 'glove', 'current');
    const withArmor = selectLateEquipment(withWeapon, 0, 'chest', 'chest-mythic', equipment, 'glove', 'current');
    expect(reconcileLateEquipment(withArmor, equipment, 'bow', 'current')[0]).toMatchObject({
      weapon: null, chest: 'chest-mythic',
    });
    expect(reconcileLateEquipment(withArmor, equipment, 'glove', 'current')[0].weapon).toBe('glove-legend');
  });

  it('removes old Epic late choices without disturbing other slots or sets', () => {
    const first = { ...emptySelectionState().lateEquipment[0], weapon: 'glove-epic', chest: 'chest-mythic' };
    const second = { ...first, weapon: 'glove-legend', head: 'head-epic' };
    const cleaned = reconcileLateEquipment([first, second], equipment, 'glove', 'current');
    expect(cleaned).toEqual([
      { ...first, weapon: null }, { ...second, head: null },
    ]);
  });

  it('keeps the selected hero build and its material calculation independent of late plans', () => {
    const hero = { ...emptySelectionState(), weaponTypeId: 'glove' as const,
      equipment: { ...emptySelectionState().equipment, weapon: 'wiki:glove:소수' } };
    const before = calculateSelectedEquipmentMaterials(hero.equipment, hero.weaponTypeId).basicMaterials;
    const late = selectLateEquipment(hero.lateEquipment, 0, 'chest', 'chest-mythic', equipment, 'glove', 'current');
    const updated = { ...hero, lateEquipment: late };
    expect(updated.equipment).toBe(hero.equipment);
    expect(calculateSelectedEquipmentMaterials(updated.equipment, updated.weaponTypeId).basicMaterials).toEqual(before);
    expect(before.length).toBeGreaterThan(0);
  });
});
