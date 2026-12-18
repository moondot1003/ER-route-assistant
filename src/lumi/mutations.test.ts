import { describe, expect, it } from 'vitest';
import { localSnapshot } from '../data/localSnapshot';
import { startLumiDraft, previewLumiEquipment } from '../domain/lumiBuild';
import { emptySelectionState } from '../domain/selectionState';
import { calculateLumiStats } from '../domain/lumiStats';
import type { Equipment, GameData } from '../domain/models';
import { executeLumiMutation } from './mutations';

const character = localSnapshot.characters[0];
const weaponTypeId = character.supportedWeaponTypes[0];
const head = (id: string, name: string, rarity: Equipment['rarity'], attackPower: number): Equipment => ({
  id, name, slot: 'head', rarity, numericStats: { attackPower },
});
const old = head('official:item:9001', '기존 머리', 'epic', 0);
const changed = head('official:item:9002', '연구용 여우 가면', 'epic', 20);
const late = head('official:item:9003', '후반 머리', 'legendary', 30);
const data: GameData = { ...localSnapshot, metadata: { ...localSnapshot.metadata, source: 'official-api' },
  equipment: [...localSnapshot.equipment, old, changed, late],
  characters: [{ ...character, baseStats: { attackPower: 50 }, levelGrowthStats: { attackPower: 2 },
    weaponMasteryBonuses: [{ weaponTypeId, uniformSections: true, perLevel: { attackPower: 0 } }] }],
};
const route = { ...emptySelectionState(), characterId: character.id, weaponTypeId,
  equipment: { ...emptySelectionState().equipment, head: old.id } };
const draft = startLumiDraft(route);
const attack = (current: typeof draft) => calculateLumiStats(data, current.selection.characterId,
  current.selection.weaponTypeId, previewLumiEquipment(current, data), current.characterLevel, current.masteryLevel)
  .find((row) => row.key === 'attackPower')?.knownSum;

describe('direct LUMI trial mutations', () => {
  it('uses official ID and whitespace-normalized name, changing only the LUMI trial and its stats', () => {
    const outcome = executeLumiMutation({ name: 'set_lumi_equipment',
      args: { slot: 'head', itemName: '연구용여우가면' } }, data, draft);
    expect(outcome.result).toMatchObject({ success: true, itemId: changed.id, name: '연구용 여우 가면' });
    expect(outcome.draft.selection.equipment.head).toBe(changed.id);
    expect(route.equipment.head).toBe(old.id);
    expect(attack(outcome.draft)).toBeGreaterThan(attack(draft)!);
  });

  it('updates character and mastery levels within 1–20 and reports the resulting stats', () => {
    const leveled = executeLumiMutation({ name: 'set_lumi_level', args: { kind: 'character', level: 10 } }, data, draft);
    expect(leveled.draft.characterLevel).toBe(10);
    expect(leveled.result.stats).toBeTruthy();
    expect(attack(leveled.draft)).toBeGreaterThan(attack(draft)!);
    const mastery = executeLumiMutation({ name: 'set_lumi_level', args: { kind: 'mastery', level: 12 } },
      data, leveled.draft);
    expect(mastery.draft.masteryLevel).toBe(12);
    expect(draft.masteryLevel).toBe(1);
    expect(executeLumiMutation({ name: 'set_lumi_level', args: { kind: 'mastery', level: 21 } },
      data, draft).result.success).toBe(false);
  });

  it('selects late gear separately, then changes its apply checkbox', () => {
    const selected = executeLumiMutation({ name: 'set_lumi_equipment',
      args: { slot: 'head', itemName: '후반 머리', placement: 'late' } }, data, draft);
    expect(selected.draft.lateTrial.head).toBe(late.id);
    expect(selected.draft.lateEnabled.head).toBe(false);
    expect(attack(selected.draft)).toBe(attack(draft));
    const enabled = executeLumiMutation({ name: 'set_lumi_late_enabled',
      args: { slot: 'head', enabled: true } }, data, selected.draft);
    expect(enabled.draft.lateEnabled.head).toBe(true);
    expect(attack(enabled.draft)).toBeGreaterThan(attack(draft)!);
    const disabled = executeLumiMutation({ name: 'set_lumi_late_enabled',
      args: { slot: 'head', enabled: false } }, data, enabled.draft);
    expect(attack(disabled.draft)).toBe(attack(draft));
  });

  it('rejects incompatible, ambiguous, and nonofficial equipment without mutation', () => {
    const wrong = executeLumiMutation({ name: 'set_lumi_equipment',
      args: { slot: 'chest', itemName: '연구용 여우 가면' } }, data, draft);
    expect(wrong.result.success).toBe(false);
    expect(wrong.draft).toBe(draft);
    const ambiguous = executeLumiMutation({ name: 'set_lumi_equipment',
      args: { slot: 'head', itemName: '연구용여우가면' } }, { ...data,
      equipment: [...data.equipment, head('official:item:9004', '연구용여우가면', 'epic', 5)] }, draft);
    expect(ambiguous.result.success).toBe(false);
    const local = executeLumiMutation({ name: 'set_lumi_equipment',
      args: { slot: 'head', itemName: '연구용 여우 가면' } }, { ...data,
      metadata: { ...data.metadata, source: 'local-snapshot' } }, draft);
    expect(local.result.success).toBe(false);
  });
});
