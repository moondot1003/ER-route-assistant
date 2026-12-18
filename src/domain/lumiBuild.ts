import { emptyEpicEquipmentSelection, equipmentSlots, selectEpicEquipment } from './equipmentSelection';
import { lateEquipmentOptions, reconcileLateEquipment } from './buildSelections';
import type { Equipment, EquipmentSelection, EquipmentSlot, GameData } from './models';
import type { SelectionState } from './selectionState';

export interface LumiDraft {
  selection: SelectionState;
  importedSelection: SelectionState;
  lateImportIndex: number;
  lateTrial: EquipmentSelection;
  lateEnabled: Record<EquipmentSlot, boolean>;
  characterLevel: number;
  masteryLevel: number;
}

export function copyBuildSelection(source: SelectionState): SelectionState {
  return { ...source, equipment: { ...source.equipment }, traits: { ...source.traits },
    lateEquipment: source.lateEquipment.map((set) => ({ ...set })) };
}

const disabledLate = (): Record<EquipmentSlot, boolean> => ({
  weapon: false, chest: false, head: false, arm: false, leg: false,
});

export function startLumiDraft(source: SelectionState): LumiDraft {
  return { selection: copyBuildSelection(source), importedSelection: copyBuildSelection(source),
    lateImportIndex: 0, lateTrial: { ...(source.lateEquipment[0] ?? emptyEpicEquipmentSelection()) },
    lateEnabled: disabledLate(), characterLevel: 1, masteryLevel: 1 };
}

export function importRouteMakerBuild(draft: LumiDraft, source: SelectionState): LumiDraft {
  return { ...draft, selection: copyBuildSelection(source), importedSelection: copyBuildSelection(source),
    lateImportIndex: 0, lateTrial: { ...(source.lateEquipment[0] ?? emptyEpicEquipmentSelection()) },
    lateEnabled: disabledLate() };
}

export function adjustLumiLevel(draft: LumiDraft, field: 'characterLevel' | 'masteryLevel', delta: number): LumiDraft {
  return { ...draft, [field]: Math.min(20, Math.max(1, draft[field] + delta)) };
}

export function hasLumiBuildChanges(draft: LumiDraft): boolean {
  return JSON.stringify(draft.selection) !== JSON.stringify(draft.importedSelection) ||
    JSON.stringify(draft.lateTrial) !== JSON.stringify(draft.importedSelection.lateEquipment[0] ?? emptyEpicEquipmentSelection()) ||
    Object.values(draft.lateEnabled).some(Boolean);
}

export function selectLumiLateEquipment(draft: LumiDraft, slot: EquipmentSlot, itemId: string | null,
  data: GameData): LumiDraft {
  if (data.equipment.find((item) => item.id === draft.selection.equipment[slot])?.usage?.lockedSlot) return draft;
  if (itemId !== null && !lateEquipmentOptions(data.equipment, slot, draft.selection.weaponTypeId,
    draft.selection.characterId).some((item) => item.id === itemId)) return draft;
  return { ...draft, lateTrial: { ...draft.lateTrial, [slot]: itemId },
    lateEnabled: itemId === null ? { ...draft.lateEnabled, [slot]: false } : draft.lateEnabled };
}

export function importLumiLateSet(draft: LumiDraft, sourceSelection: SelectionState, data: GameData): LumiDraft {
  const source = sourceSelection.lateEquipment[draft.lateImportIndex];
  if (!source) return draft;
  const allowed = reconcileLateEquipment([source], data.equipment,
    draft.selection.weaponTypeId, draft.selection.characterId)[0];
  const lateTrial = { ...allowed };
  const lateEnabled = { ...draft.lateEnabled };
  for (const slot of equipmentSlots) {
    if (data.equipment.find((item) => item.id === draft.selection.equipment[slot])?.usage?.lockedSlot) {
      lateTrial[slot] = null;
      lateEnabled[slot] = false;
    }
  }
  return { ...draft, lateTrial, lateEnabled };
}

export function selectLumiEquipment(draft: LumiDraft, slot: EquipmentSlot, itemId: string | null,
  data: GameData): LumiDraft {
  const selection = draft.selection;
  return { ...draft, selection: { ...selection, equipment: selectEpicEquipment(selection.equipment,
    slot, itemId, selection.weaponTypeId, data.equipment, selection.characterId) } };
}

export function previewLumiEquipment(draft: LumiDraft, data: GameData): EquipmentSelection {
  return Object.fromEntries(equipmentSlots.map((slot) => [slot,
    draft.lateEnabled[slot] && draft.lateTrial[slot] &&
      !data.equipment.find((item) => item.id === draft.selection.equipment[slot])?.usage?.lockedSlot
      ? draft.lateTrial[slot] : draft.selection.equipment[slot],
  ])) as EquipmentSelection;
}

const confirmedFamilies: Record<string, string> = {
  '예열': '예열', '예열 - 증강': '예열', '예열 - 강화': '예열',
};

export function duplicateEquipmentEffects(equipment: EquipmentSelection,
  available: readonly Equipment[]): { family: string; slots: EquipmentSlot[]; names: string[] }[] {
  const byId = new Map(available.map((item) => [item.id, item]));
  const found = new Map<string, { slots: EquipmentSlot[]; names: string[] }>();
  for (const slot of equipmentSlots) {
    const item = byId.get(equipment[slot] ?? '');
    if (!item) continue;
    for (const effect of item.uniqueEffects ?? []) {
      const family = confirmedFamilies[effect.name] ?? effect.name;
      const group = found.get(family) ?? { slots: [], names: [] };
      if (!group.slots.includes(slot)) group.slots.push(slot);
      if (!group.names.includes(item.name)) group.names.push(item.name);
      found.set(family, group);
    }
  }
  return [...found].filter(([, group]) => group.slots.length > 1)
    .map(([family, group]) => ({ family, ...group }));
}
