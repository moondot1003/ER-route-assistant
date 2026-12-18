import { describe, expect, it } from 'vitest';
import { localSnapshot } from '../data/localSnapshot';
import type { Equipment, GameData } from './models';
import { emptySelectionState } from './selectionState';
import { adjustLumiLevel, duplicateEquipmentEffects, hasLumiBuildChanges, importLumiLateSet, importRouteMakerBuild,
  previewLumiEquipment, selectLumiEquipment, selectLumiLateEquipment, startLumiDraft } from './lumiBuild';

const epicWeapon: Equipment = { id: 'epic-glove', name: '영웅 글러브', rarity: 'epic', slot: 'weapon', weaponTypeId: 'glove' };
const otherWeapon: Equipment = { ...epicWeapon, id: 'other-glove', name: '다른 글러브' };
const legendWeapon: Equipment = { ...epicWeapon, id: 'legend-glove', name: '전설 글러브', rarity: 'legendary' };
const epicChest: Equipment = { id: 'epic-chest', name: '영웅 옷', rarity: 'epic', slot: 'chest' };
const lateChest: Equipment = { ...epicChest, id: 'legend-chest', name: '전설 옷', rarity: 'legendary' };
const data: GameData = { ...localSnapshot,
  equipment: [epicWeapon, otherWeapon, legendWeapon, epicChest, lateChest] };

describe('independent LUMI build', () => {
  it('keeps character and mastery levels independent within 1–20', () => {
    const initial = startLumiDraft(emptySelectionState());
    expect(adjustLumiLevel(initial, 'characterLevel', -1)).toMatchObject({ characterLevel: 1, masteryLevel: 1 });
    const maxCharacter = adjustLumiLevel(initial, 'characterLevel', 25);
    expect(maxCharacter).toMatchObject({ characterLevel: 20, masteryLevel: 1 });
    expect(adjustLumiLevel(maxCharacter, 'masteryLevel', 30)).toMatchObject({ characterLevel: 20, masteryLevel: 20 });
  });
  it('copies once, changes only the draft, and imports the latest Route Maker build on request', () => {
    const source = { ...emptySelectionState(), characterId: 'c1', weaponTypeId: 'glove' as const,
      equipment: { ...emptySelectionState().equipment, weapon: epicWeapon.id, chest: epicChest.id },
      lateEquipment: [{ ...emptySelectionState().equipment, weapon: legendWeapon.id, chest: lateChest.id }] };
    let draft = startLumiDraft(source);
    expect(hasLumiBuildChanges(draft)).toBe(false);
    draft = selectLumiEquipment(draft, 'weapon', otherWeapon.id, data);
    expect(source.equipment.weapon).toBe(epicWeapon.id);
    expect(draft.selection.equipment.weapon).toBe(otherWeapon.id);
    expect(draft.importedSelection.equipment.weapon).toBe(epicWeapon.id);
    expect(hasLumiBuildChanges(draft)).toBe(true);
    draft = { ...draft, lateEnabled: { ...draft.lateEnabled, chest: true }, characterLevel: 12 };
    expect(previewLumiEquipment(draft, data)).toMatchObject({ weapon: otherWeapon.id, chest: lateChest.id });
    const changedSource = { ...source, equipment: { ...source.equipment, weapon: epicWeapon.id, chest: null } };
    expect(draft.selection.equipment.chest).toBe(epicChest.id);
    const imported = importRouteMakerBuild(draft, changedSource);
    expect(imported.selection.equipment.chest).toBeNull();
    expect(imported.characterLevel).toBe(12);
    expect(imported.lateEnabled.chest).toBe(false);
    expect(hasLumiBuildChanges(imported)).toBe(false);
  });

  it('keeps direct late choices separate from Route Maker and applies only checked slots', () => {
    const source = { ...emptySelectionState(), characterId: 'c1', weaponTypeId: 'glove' as const,
      equipment: { ...emptySelectionState().equipment, weapon: epicWeapon.id, chest: epicChest.id },
      lateEquipment: [{ ...emptySelectionState().equipment, weapon: legendWeapon.id },
        { ...emptySelectionState().equipment, chest: lateChest.id }] };
    let draft = startLumiDraft(source);
    draft = selectLumiLateEquipment(draft, 'chest', lateChest.id, data);
    expect(source.lateEquipment[0].chest).toBeNull();
    expect(previewLumiEquipment(draft, data).chest).toBe(epicChest.id);
    draft = { ...draft, lateEnabled: { ...draft.lateEnabled, chest: true } };
    expect(previewLumiEquipment(draft, data)).toMatchObject({ weapon: epicWeapon.id, chest: lateChest.id });
    draft = { ...draft, lateImportIndex: 1 };
    const imported = importLumiLateSet(draft, source, data);
    expect(imported.lateTrial).toMatchObject({ weapon: null, chest: lateChest.id });
    expect(imported.lateEnabled.chest).toBe(true);
    expect(imported.selection.equipment).toEqual(source.equipment);
    expect(imported.importedSelection.equipment).toEqual(source.equipment);
    expect(selectLumiLateEquipment(imported, 'chest', epicChest.id, data)).toBe(imported);
    const cleared = selectLumiLateEquipment(imported, 'chest', null, data);
    expect(cleared.lateEnabled.chest).toBe(false);
    expect(previewLumiEquipment(cleared, data).chest).toBe(epicChest.id);
  });

  it('enforces character-specific fixed equipment in the independent draft', () => {
    const priyaHead: Equipment = { id: 'priya-head', name: '만개하는 선율', rarity: 'epic', slot: 'head',
      usage: { ownerCharacterId: 'priya', grantedAtStart: false, providedByPassive: true,
        autoSelect: true, lockedSlot: true, countsForCrafting: false } };
    const otherHead: Equipment = { id: 'other-head', name: '일반 머리', rarity: 'epic', slot: 'head' };
    const priyaData = { ...data, equipment: [...data.equipment, priyaHead, otherHead] };
    const selection = { ...emptySelectionState(), characterId: 'priya', equipment: {
      ...emptySelectionState().equipment, head: priyaHead.id } };
    const draft = startLumiDraft(selection);
    expect(selectLumiEquipment(draft, 'head', otherHead.id, priyaData).selection.equipment.head).toBe(priyaHead.id);
    expect(selectLumiEquipment(draft, 'head', null, priyaData).selection.equipment.head).toBe(priyaHead.id);
    expect(selectLumiLateEquipment(draft, 'head', lateChest.id, priyaData)).toBe(draft);
    const forced = { ...draft, lateTrial: { ...draft.lateTrial, head: 'late-head' },
      lateEnabled: { ...draft.lateEnabled, head: true } };
    expect(previewLumiEquipment(forced, priyaData).head).toBe(priyaHead.id);
  });

  it('flags only a confirmed effect family and the items carrying it', () => {
    const withEffects: Equipment[] = [
      { ...epicWeapon, uniqueEffects: [{ name: '예열', description: '' }] },
      { ...epicChest, uniqueEffects: [{ name: '예열 - 증강', description: '' }] },
      { ...otherWeapon, uniqueEffects: [{ name: '다른 효과', description: '' }] },
    ];
    expect(duplicateEquipmentEffects({ weapon: epicWeapon.id, chest: epicChest.id, head: null, arm: null, leg: null }, withEffects))
      .toEqual([{ family: '예열', slots: ['weapon', 'chest'], names: ['영웅 글러브', '영웅 옷'] }]);
  });
});
