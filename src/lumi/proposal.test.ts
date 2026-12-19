import { describe, expect, it } from 'vitest';
import { localSnapshot } from '../data/localSnapshot';
import { calculateSelectedEquipmentMaterials } from '../data/craftingRequirements';
import { epicEquipmentOptions } from '../domain/equipmentSelection';
import { startLumiDraft } from '../domain/lumiBuild';
import { emptySelectionState } from '../domain/selectionState';
import type { EquipmentSelection, GameData } from '../domain/models';
import type { SelectionState } from '../domain/selectionState';
import { applyLumiProposal, type LumiProposal } from './proposal';
import { resolveLumiApproval } from './dialogueApproval';
import { applyProposalToLumiDraft } from './proposal';

const character = localSnapshot.characters[0];
const weaponTypeId = character.supportedWeaponTypes[0];
const equipment = Object.fromEntries((['weapon', 'chest', 'head', 'arm', 'leg'] as const)
  .map((slot) => [slot, epicEquipmentOptions(localSnapshot.equipment, slot, weaponTypeId, character.id)[0]?.id ?? null])) as EquipmentSelection;
const selection: SelectionState = { ...emptySelectionState(), characterId: 'official:character:1', weaponTypeId, equipment };
const original = localSnapshot.equipment.find((item) => item.id === equipment.head)!;
const alternate = epicEquipmentOptions(localSnapshot.equipment, 'head', weaponTypeId, character.id)
  .find((item) => item.id !== original.id)!;
const candidateId = 'official:item:999901';
const sourceRecipe = localSnapshot.recipes.find((recipe) => recipe.resultItemId === alternate.id)!;
const data: GameData = { ...localSnapshot,
  metadata: { ...localSnapshot.metadata, source: 'official-api' },
  characters: [{ ...character, id: selection.characterId }],
  equipment: [...localSnapshot.equipment, { ...alternate, id: candidateId }],
  items: [...localSnapshot.items, { id: candidateId, name: alternate.name, rarity: alternate.rarity }],
  recipes: [...localSnapshot.recipes, { ...sourceRecipe, resultItemId: candidateId }],
};
const proposal: LumiProposal = { itemId: candidateId, name: alternate.name, slot: 'head', slotName: '머리',
  rarity: 'epic', rarityName: '영웅', basis: 'epic', goal: 'attackSpeed', goalName: '공격 속도',
  before: '1.1', after: '1.2', losses: ['방어력 −5'], currentItemId: original.id,
  currentName: original.name, checkedCount: 20, returnedCount: 5,
  characterId: selection.characterId, weaponTypeId, target: 'epic', buildTarget: 'route-maker' };
const materials = (current: SelectionState) => calculateSelectedEquipmentMaterials(
  current.equipment, current.weaponTypeId, data, current.characterId).basicMaterials;

describe('approved LUMI proposal', () => {
  it('leaves Route Maker and LUMI untouched before approval, then changes only the approved epic slot', () => {
    const draft = startLumiDraft(selection);
    const before = materials(selection);
    const result = applyLumiProposal(data, selection, selection, proposal);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(selection.equipment.head).toBe(original.id);
    expect(draft.selection.equipment.head).toBe(original.id);
    expect(result.selection.equipment).toEqual({ ...selection.equipment, head: candidateId });
    expect(result.selection.lateEquipment).toEqual(selection.lateEquipment);
    expect(materials(result.selection)).not.toEqual(before);
  });

  it('rejects stale character, weapon, slot, baseline, and incompatible candidates', () => {
    expect(applyLumiProposal(data, { ...selection, characterId: 'other' }, selection, proposal).ok).toBe(false);
    expect(applyLumiProposal(data, { ...selection, weaponTypeId: null }, selection, proposal).ok).toBe(false);
    expect(applyLumiProposal(data, { ...selection, equipment: { ...selection.equipment, head: 'other' } },
      selection, proposal).ok).toBe(false);
    expect(applyLumiProposal(data, selection, selection, { ...proposal, currentItemId: 'other' }).ok).toBe(false);
    expect(applyLumiProposal(data, selection, selection, { ...proposal, slot: 'weapon' }).ok).toBe(false);
    expect(applyLumiProposal(data, selection, selection, { ...proposal, itemId: 'wiki:head:fake' }).ok).toBe(false);
  });

  it('places a confirmed legendary item in late set 1 while preserving epic crafting', () => {
    const lateItemId = 'official:item:999902';
    const lateData: GameData = { ...data, equipment: [...data.equipment,
      { ...alternate, id: lateItemId, rarity: 'legendary' }] };
    const lateProposal: LumiProposal = { ...proposal, itemId: lateItemId,
      rarity: 'legendary', rarityName: '전설', target: 'late' };
    const before = materials(selection);
    const result = applyLumiProposal(lateData, selection, selection, lateProposal);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.selection.lateEquipment[0].head).toBe(lateItemId);
    expect(result.selection.equipment).toEqual(selection.equipment);
    expect(materials(result.selection)).toEqual(before);
  });
});

describe('one pending proposal in dialogue', () => {
  const routePending = { proposal, routeSnapshot: selection, draftSnapshot: startLumiDraft(selection) };
  it('does not apply a suggestion before one clear approval, and rejects missing or ambiguous approvals', () => {
    const draft = startLumiDraft(selection);
    expect(resolveLumiApproval('응', null, data, selection, draft)).toMatchObject({ handled: true,
      pending: null });
    expect(resolveLumiApproval('응, 둘 다 적용해줘', routePending, data, selection, draft)).toMatchObject({
      handled: true, pending: routePending });
    expect(resolveLumiApproval('비교해줘', routePending, data, selection, draft)).toEqual({ handled: false });
    const rejected = resolveLumiApproval('아니요', routePending, data, selection, draft);
    expect(rejected).toMatchObject({ handled: true, pending: null });
    expect(selection.equipment.head).toBe(original.id);
  });

  it('applies only the approved Route Maker slot, and rejects stale, incompatible, or replayed proposals', () => {
    const draft = startLumiDraft(selection);
    const approved = resolveLumiApproval('그걸로 해줘', routePending, data, selection, draft);
    expect(approved.handled).toBe(true);
    if (!approved.handled) return;
    expect(approved.routeSelection?.equipment.head).toBe(candidateId);
    expect(approved.draft).toBeUndefined();
    expect(materials(approved.routeSelection!)).not.toEqual(materials(selection));
    const replay = resolveLumiApproval('응', approved.pending, data, approved.routeSelection!, draft);
    expect(replay.handled && replay.routeSelection).toBeUndefined();
    const stale = resolveLumiApproval('응', routePending, data,
      { ...selection, equipment: { ...selection.equipment, head: 'changed' } }, draft);
    expect(stale.handled && stale.routeSelection).toBeUndefined();
    const incompatible = { ...proposal, itemId: 'official:item:999999' };
    const denied = resolveLumiApproval('응', { ...routePending, proposal: incompatible }, data, selection, draft);
    expect(denied.handled && denied.routeSelection).toBeUndefined();
  });

  it('applies a legendary or mythic proposal to late set 1 without changing epic materials', () => {
    for (const rarity of ['legendary', 'mythic'] as const) {
      const itemId = `official:item:${rarity === 'legendary' ? 999902 : 999903}`;
      const laterData: GameData = { ...data, equipment: [...data.equipment,
        { ...alternate, id: itemId, rarity }] };
      const laterProposal: LumiProposal = { ...proposal, itemId, rarity,
        rarityName: rarity === 'legendary' ? '전설' : '초월', target: 'late' };
      const approved = resolveLumiApproval('좋아', { ...routePending, proposal: laterProposal },
        laterData, selection, startLumiDraft(selection));
      expect(approved.handled && approved.routeSelection?.lateEquipment[0].head).toBe(itemId);
      expect(approved.handled && approved.routeSelection?.equipment).toEqual(selection.equipment);
    }
  });

  it('applies a proposal to the LUMI trial only when that target was stated', () => {
    const draft = startLumiDraft(selection);
    const lumiProposal: LumiProposal = { ...proposal, buildTarget: 'lumi' };
    const pending = { ...routePending, proposal: lumiProposal };
    expect(applyProposalToLumiDraft(data, draft, draft, lumiProposal).ok).toBe(true);
    const approved = resolveLumiApproval('응', pending, data, selection, draft);
    expect(approved.handled && approved.draft?.selection.equipment.head).toBe(candidateId);
    expect(approved.handled && approved.routeSelection).toBeUndefined();
    expect(selection.equipment.head).toBe(original.id);
    const staleDraft = { ...draft, characterLevel: 10 };
    const stale = resolveLumiApproval('응', pending, data, selection, staleDraft);
    expect(stale.handled && stale.draft).toBeUndefined();
  });

  it('accepts natural clear replies to one pending LUMI head recommendation', () => {
    const draft = startLumiDraft(selection);
    const pending = { ...routePending, proposal: { ...proposal, buildTarget: 'lumi' as const } };
    for (const reply of ['응 부탁해', '좋아, 그렇게 해줘', '그래 바꿔줘', '응']) {
      const result = resolveLumiApproval(reply, pending, data, selection, draft);
      expect(result.handled && result.draft?.selection.equipment.head).toBe(candidateId);
      expect(result.handled && result.routeSelection).toBeUndefined();
      expect(result.handled && result.pending).toBeNull();
      expect(selection.equipment.head).toBe(original.id);
    }
  });

  it('does not treat a condition or different equipment as consent', () => {
    const draft = startLumiDraft(selection);
    const pending = { ...routePending, proposal: { ...proposal, buildTarget: 'lumi' as const } };
    for (const reply of ['응 부탁해, 방어력이 덜 내려가면', '좋아, 다른 장비로 바꿔줘', '응, Route Maker에도 적용해줘']) {
      const result = resolveLumiApproval(reply, pending, data, selection, draft);
      expect(result.handled && result.draft).toBeUndefined();
      expect(result.handled && result.routeSelection).toBeUndefined();
      expect(result.handled && result.pending).toEqual(pending);
    }
    expect(resolveLumiApproval('응 부탁해', null, data, selection, draft)).toMatchObject({
      handled: true, pending: null,
    });
  });
});
