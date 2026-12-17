import type { Character, GameIcons, IconMetadata } from '../domain/models';
import type { WeaponTypeId } from '../domain/weaponTypes';

interface Inputs {
  characters: readonly (Character & { resource?: string | null })[];
  weaponTypes: readonly { id: WeaponTypeId; ko: string }[];
  items: readonly { id: string; name: string }[];
  tacticalSkills?: readonly { code: number; name: string | null; iconKey: string | null }[];
  traits?: readonly { code: number; name: string | null }[];
}

function icon(id: string, name: string, assetKey: string | null = null): IconMetadata {
  return { id, name, imageUrl: null, assetKey };
}

export function createIconMetadata(inputs: Inputs): GameIcons {
  return {
    characters: new Map(inputs.characters.map((entry) => [entry.id,
      icon(entry.id, entry.name, entry.resource ?? null)])),
    weaponTypes: new Map(inputs.weaponTypes.map((entry) => [entry.id, icon(entry.id, entry.ko)])),
    items: new Map(inputs.items.map((entry) => [entry.id, icon(entry.id, entry.name)])),
    tacticalSkills: new Map((inputs.tacticalSkills ?? []).map((entry) => [entry.code,
      icon(String(entry.code), entry.name ?? `전술스킬 ${entry.code}`, entry.iconKey)])),
    traits: new Map((inputs.traits ?? []).map((entry) => [entry.code,
      icon(String(entry.code), entry.name ?? `특성 ${entry.code}`)])),
    skills: new Map(['q', 'w', 'e', 'r', 't'].map((letter) => [letter,
      icon(letter, `스킬 ${letter.toUpperCase()}`)])),
  };
}
