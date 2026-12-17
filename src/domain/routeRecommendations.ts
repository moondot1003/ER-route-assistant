import { deriveMaterialTables, type MaterialAvailability, type PlanMaterial } from './materialPlan';

export interface RouteRegion {
  id: string;
  name: string;
  adjacentRegionIds?: readonly string[];
  hasHyperloop?: boolean;
  boundaryHyperloopRegionId?: string;
}

export interface RouteRecommendation {
  orderedRegionIds: string[];
  travelLegs: RouteTravelLeg[];
  maxViaRegions: number;
  totalViaRegions: number;
  droneCalls: 0 | 1;
  droneMaterialId: string | null;
  droneMaterialName: string | null;
  /** Required units first obtainable in each visited region, without double counting. */
  earlyMaterialUnits: number[];
  earlyMaterialTypes: number[];
}

export interface RouteTravelLeg {
  fromRegionId: string;
  toRegionId: string;
  viaRegionIds: string[];
  method: 'walk' | 'hyperloop' | 'walk-then-hyperloop';
}

/** Walk through verified adjacent areas, then optionally take a hyperloop to the target. */
function findTravelLeg(fromId: string, toId: string, regionById: ReadonlyMap<string, RouteRegion>,
  futureFarmingIds: ReadonlySet<string>): RouteTravelLeg | null {
  const from = regionById.get(fromId);
  if (!from || !regionById.has(toId)) return null;
  const queue: string[][] = [[fromId]];
  const visited = new Set([fromId]);
  for (let index = 0; index < queue.length; index += 1) {
    const path = queue[index];
    const current = regionById.get(path[path.length - 1])!;
    const viaRegionIds = path.slice(1);
    if (current.adjacentRegionIds?.includes(toId)) {
      return { fromRegionId: fromId, toRegionId: toId, viaRegionIds,
        method: 'walk' };
    }
    if (current.hasHyperloop === true) {
      return { fromRegionId: fromId, toRegionId: toId, viaRegionIds,
        method: viaRegionIds.length ? 'walk-then-hyperloop' : 'hyperloop' };
    }
    // Equal-length paths have no verified time advantage; use a stable name order.
    const neighbors = [...(current.adjacentRegionIds ?? [])].sort((a, b) =>
      (regionById.get(a)?.name ?? a).localeCompare(regionById.get(b)?.name ?? b, 'ko'));
    for (const neighborId of neighbors) {
      if (visited.has(neighborId) || futureFarmingIds.has(neighborId) || !regionById.has(neighborId)) continue;
      visited.add(neighborId);
      queue.push([...path, neighborId]);
    }
  }
  return null;
}

function compareByPriority(a: RouteRecommendation, b: RouteRecommendation, names: ReadonlyMap<string, string>): number {
  const countDifference = a.orderedRegionIds.length - b.orderedRegionIds.length;
  if (countDifference) return countDifference;
  if (a.droneCalls !== b.droneCalls) return a.droneCalls - b.droneCalls;
  if (a.maxViaRegions !== b.maxViaRegions) return a.maxViaRegions - b.maxViaRegions;
  if (a.totalViaRegions !== b.totalViaRegions) return a.totalViaRegions - b.totalViaRegions;
  for (let index = 0; index < a.orderedRegionIds.length; index += 1) {
    const scoreDifference = b.earlyMaterialTypes[index] - a.earlyMaterialTypes[index];
    if (scoreDifference) return scoreDifference;
  }
  for (let index = 0; index < a.orderedRegionIds.length; index += 1) {
    const nameDifference = names.get(a.orderedRegionIds[index])!.localeCompare(names.get(b.orderedRegionIds[index])!, 'ko');
    if (nameDifference) return nameDifference;
  }
  return a.orderedRegionIds.join('|').localeCompare(b.orderedRegionIds.join('|'));
}

/** A visited region supplies a material type without a regional quantity cap. */
export function evaluateOrderedRoute(
  materials: readonly PlanMaterial[],
  orderedRegionIds: readonly string[],
  availability: MaterialAvailability,
  regions: readonly RouteRegion[] = [],
): RouteRecommendation | null {
  if (orderedRegionIds.length < 1 || orderedRegionIds.length > 3 ||
    new Set(orderedRegionIds).size !== orderedRegionIds.length) return null;
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const travelLegs: RouteTravelLeg[] = [];
  for (let index = 0; index < orderedRegionIds.length - 1; index += 1) {
    const leg = findTravelLeg(orderedRegionIds[index], orderedRegionIds[index + 1], regionById,
      new Set(orderedRegionIds.slice(index + 2)));
    if (!leg) return null;
    travelLegs.push(leg);
  }
  const tables = deriveMaterialTables(materials, { routeRegionIds: [...orderedRegionIds], droneQuantities: {} }, availability);
  if (tables.missing.length > 1) return null;
  const missing = tables.missing[0];
  if (missing && (!Number.isSafeInteger(missing.droneUnitsPerCall) ||
    missing.droneUnitsPerCall === null || missing.droneUnitsPerCall < missing.quantity)) return null;

  const counted = new Set<string>();
  const earlyMaterialTypes: number[] = [];
  const earlyMaterialUnits = orderedRegionIds.map((regionId) => {
    const available = availability.get(regionId)!;
    let units = 0;
    let types = 0;
    for (const material of materials) {
      if (available.has(material.itemId) && !counted.has(material.itemId)) {
        counted.add(material.itemId);
        units += material.quantity;
        types += 1;
      }
    }
    earlyMaterialTypes.push(types);
    return units;
  });
  return {
    orderedRegionIds: [...orderedRegionIds],
    travelLegs,
    maxViaRegions: Math.max(0, ...travelLegs.map((leg) => leg.viaRegionIds.length)),
    totalViaRegions: travelLegs.reduce((total, leg) => total + leg.viaRegionIds.length, 0),
    droneCalls: missing ? 1 : 0,
    droneMaterialId: missing?.itemId ?? null,
    droneMaterialName: missing?.name ?? null,
    earlyMaterialUnits,
    earlyMaterialTypes,
  };
}

function permutations(ids: readonly string[]): string[][] {
  if (ids.length === 1) return [[ids[0]]];
  return ids.flatMap((id, index) => permutations(ids.filter((_, otherIndex) => otherIndex !== index))
    .map((tail) => [id, ...tail]));
}

/** Evaluate every visiting order independently; filter before taking the limit. */
export function recommendRoutes(
  materials: readonly PlanMaterial[],
  regions: readonly RouteRegion[],
  availability: MaterialAvailability,
  limit = 10,
  includeDroneRoutes = true,
): RouteRecommendation[] {
  if (materials.length === 0 || limit <= 0) return [];
  const names = new Map(regions.map((region) => [region.id, region.name]));
  if (names.size !== regions.length) throw new Error('중복 지역 ID가 있습니다.');
  const candidates: RouteRecommendation[] = [];

  function visitCombinations(startIndex: number, chosen: string[]) {
    if (chosen.length > 0) {
      const orderedCandidates = permutations(chosen)
        .map((ordered) => evaluateOrderedRoute(materials, ordered, availability, regions))
        .filter((candidate): candidate is RouteRecommendation => candidate !== null);
      candidates.push(...orderedCandidates);
    }
    if (chosen.length === 3) return;
    for (let index = startIndex; index < regions.length; index += 1) {
      visitCombinations(index + 1, [...chosen, regions[index].id]);
    }
  }

  visitCombinations(0, []);
  const eligible = includeDroneRoutes ? candidates : candidates.filter((route) => route.droneCalls === 0);
  return eligible.sort((a, b) => compareByPriority(a, b, names)).slice(0, limit);
}
