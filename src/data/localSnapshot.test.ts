import { describe, expect, it } from 'vitest';
import type { GameData } from '../domain/models';
import { emptyEpicEquipmentSelection } from '../domain/equipmentSelection';
import { findCraftableEquipment } from '../domain/craftableEquipment';
import { recommendRoutes } from '../domain/routeRecommendations';
import { acquisitionForBasicMaterialWithData, calculateSelectedEquipmentMaterials } from './craftingRequirements';
import { buildMaterialAvailability } from './materialAvailability';
import { createIconMetadata } from './iconMetadata';

const makeData = (clothNeeded: number, clothInRegion: boolean): GameData => {
  const regions = [{ id: 'test-area', name: '테스트 지역', items: clothInRegion
    ? [{ itemId: 'test-cloth', itemName: '천', quantity: 1 }] : [] }];
  return {
    icons: createIconMetadata({ characters: [], weaponTypes: [], items: [] }),
    tacticalSkills: [], traits: [],
    metadata: {
      source: 'local-snapshot', snapshotRevision: null, patchVersion: null,
      sources: { characters: 'test', equipment: 'test', materials: 'test', recipes: 'test',
        regions: 'test', fieldGathering: 'test', startingInventory: 'test' },
      officialIds: { characters: new Map(), items: new Map(), regions: new Map() },
    },
    characters: [], weaponTypes: [],
    equipment: [{ id: 'test-armor', name: '시험 갑옷', rarity: 'epic', slot: 'chest', visibleStatText: ['검증 전'] }],
    materials: [{ id: 'test-cloth', name: '천', rarity: 'common', acquisition: 'container' }],
    items: [
      { id: 'test-armor', name: '시험 갑옷', rarity: 'epic' },
      { id: 'test-cloth', name: '천', rarity: 'common' },
      { id: 'test-shirt', name: '셔츠', rarity: 'common' },
      { id: 'test-shoes', name: '운동화', rarity: 'common' },
    ],
    recipes: [{ resultItemId: 'test-armor', outputQuantity: 1,
      ingredients: [{ itemId: 'test-cloth', quantity: clothNeeded }] }],
    startingInventory: { commonWeaponByType: {}, shirtItemId: 'test-shirt', sneakersItemId: 'test-shoes' },
    regions, fieldGatheringRules: [],
    materialAvailability: buildMaterialAvailability(regions, []),
    acquisitionUnits: { containerDefault: 1, fieldDefault: 2, byItemId: new Map() },
  };
};

describe('supplied game data', () => {
  it('changes crafting, route, and craftable results with an independent data bundle', () => {
    const first = makeData(1, true);
    const second = makeData(2, false);
    const selection = { ...emptyEpicEquipmentSelection(), chest: 'test-armor' };
    const materialsFor = (data: GameData) => calculateSelectedEquipmentMaterials(selection, null, data)
      .basicMaterials.map((material) => acquisitionForBasicMaterialWithData(material, data));

    expect(materialsFor(first).map(({ quantity }) => quantity)).toEqual([1]);
    expect(materialsFor(second).map(({ quantity }) => quantity)).toEqual([2]);
    expect(recommendRoutes(materialsFor(first), first.regions, first.materialAvailability)).toHaveLength(1);
    expect(recommendRoutes(materialsFor(second), second.regions, second.materialAvailability)).toEqual([]);
    expect(findCraftableEquipment(['test-area'], null, first.materialAvailability, first).chest.direct)
      .toHaveLength(1);
    expect(findCraftableEquipment(['test-area'], null, second.materialAvailability, second).chest.direct)
      .toHaveLength(0);
  });
});
