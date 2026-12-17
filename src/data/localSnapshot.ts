import type { GameData } from '../domain/models';
import { weaponTypes } from '../domain/weaponTypes';
import { buildMaterialAvailability } from './materialAvailability';
import { mockCatalog } from './mockCatalog';
import { equipmentCatalog } from './equipmentCatalog';
import { materialCatalog } from './materialCatalog';
import { commonItemReferences } from './commonItemReferences';
import { craftingRecipes } from './craftingRecipes';
import { materialRecipes } from './materialRecipes';
import { regionLootSample, REGION_LOOT_SOURCE, commonItemId } from './regionLootSample';
import { fieldGatheringRules } from './fieldGatheringRules';
import { startingEquipmentReference } from './startingEquipmentReference';
import { createIconMetadata } from './iconMetadata';
import { localRouteMovement } from './localRouteMovement';

const items = new Map([...commonItemReferences, ...materialCatalog, ...equipmentCatalog]
  .map((item) => [item.id, { id: item.id, name: item.name, rarity: item.rarity }] as const));

/** Data at the midterm submission revision; no unverified official IDs or patch number. */
export const localSnapshot: GameData = {
  tacticalSkills: [],
  traits: [],
  icons: createIconMetadata({ characters: mockCatalog.characters, weaponTypes,
    items: [...items.values()] }),
  metadata: {
    source: 'local-snapshot', snapshotRevision: '444a5f9', patchVersion: null,
    sources: {
      characters: 'fictional demonstration data',
      equipment: 'NamuWiki equipment pages and recorded in-game corrections',
      materials: 'NamuWiki materials page and local references',
      recipes: 'NamuWiki pages and recorded in-game corrections',
      regions: REGION_LOOT_SOURCE,
      fieldGathering: 'player-provided rules',
      startingInventory: 'player-provided reference',
    },
    officialIds: { characters: new Map(), items: new Map(), regions: new Map() },
  },
  characters: mockCatalog.characters,
  weaponTypes,
  equipment: equipmentCatalog,
  materials: materialCatalog,
  items: [...items.values()],
  recipes: [...craftingRecipes, ...materialRecipes],
  startingInventory: startingEquipmentReference,
  regions: regionLootSample.map((region) => ({ ...region, ...localRouteMovement(region.id) })),
  fieldGatheringRules,
  materialAvailability: buildMaterialAvailability(regionLootSample, fieldGatheringRules),
  acquisitionUnits: { containerDefault: 1, fieldDefault: 2, byItemId: new Map([[commonItemId('고철'), 2]]) },
};
