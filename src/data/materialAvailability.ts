import type { MaterialAvailability } from '../domain/materialPlan';
import { fieldGatheringRules } from './fieldGatheringRules';
import { regionLootSample } from './regionLootSample';
import type { GameData } from '../domain/models';

/** Membership only: the source's region-wide quantities are intentionally ignored. */
export function buildMaterialAvailability(
  regions: GameData['regions'], rules: GameData['fieldGatheringRules'],
): MaterialAvailability {
  const byRegion = new Map(regions.map((region) => [
    region.id,
    new Set(region.items.map((item) => item.itemId)),
  ]));
  for (const rule of rules) {
    for (const regionId of rule.availableRegionIds) {
      const materials = byRegion.get(regionId);
      if (!materials) throw new Error(`채집 규칙의 지역 ID가 없습니다: ${regionId}`);
      materials.add(rule.materialId);
    }
  }
  return byRegion;
}

export const materialAvailabilityByRegion = buildMaterialAvailability(regionLootSample, fieldGatheringRules);
