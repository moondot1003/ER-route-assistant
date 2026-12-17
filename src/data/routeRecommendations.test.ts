import { describe, expect, it } from 'vitest';
import { emptyEpicEquipmentSelection } from '../domain/equipmentSelection';
import { recommendRoutes } from '../domain/routeRecommendations';
import { acquisitionForBasicMaterial, calculateSelectedEquipmentMaterials } from './craftingRequirements';
import { materialAvailabilityByRegion } from './materialAvailability';
import { localSnapshot } from './localSnapshot';

describe('integrated route suggestions', () => {
  it('keeps unverified fallback walking links closed and distinguishes boundary access', () => {
    const region = (id: string) => localSnapshot.regions.find((entry) => entry.id === id)!;
    expect(region('beach').hasHyperloop).not.toBe(true);
    expect(region('beach').adjacentRegionIds).not.toContain('stream');
    expect(region('alley').hasHyperloop).not.toBe(true);
    expect(region('alley').adjacentRegionIds).not.toContain('stream');
    expect(region('stream').hasHyperloop).toBe(true);
    expect(region('fire-station').hasHyperloop).toBe(true);
    expect(region('fire-station').adjacentRegionIds).toContain('school');
    expect(region('police-station').hasHyperloop).not.toBe(true);
    expect(region('police-station').adjacentRegionIds).toContain('temple');
    expect(region('police-station').boundaryHyperloopRegionId).toBe('temple');
  });
  it('uses the selected single Epic item and updates recommendations for a changed weapon', () => {
    const glove = { ...emptyEpicEquipmentSelection(), weapon: 'wiki:glove:소수' };
    const bow = { ...emptyEpicEquipmentSelection(), weapon: 'wiki:bow:트윈보우' };
    const forSelection = (selection: typeof glove, weaponType: 'glove' | 'bow') => recommendRoutes(
      calculateSelectedEquipmentMaterials(selection, weaponType).basicMaterials.map(acquisitionForBasicMaterial),
      localSnapshot.regions,
      materialAvailabilityByRegion,
    );
    const gloveRoutes = forSelection(glove, 'glove');
    const bowRoutes = forSelection(bow, 'bow');
    expect(gloveRoutes.length).toBeGreaterThan(0);
    expect(bowRoutes.length).toBeGreaterThan(0);
    expect(gloveRoutes.map((route) => route.orderedRegionIds)).not.toEqual(bowRoutes.map((route) => route.orderedRegionIds));
    expect(gloveRoutes.every((route) => route.orderedRegionIds.length <= 3 && route.droneCalls <= 1)).toBe(true);
  });
});
