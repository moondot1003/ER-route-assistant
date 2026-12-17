import { describe, expect, it } from 'vitest';
import type { PlanMaterial } from './materialPlan';
import { evaluateOrderedRoute, recommendRoutes, type RouteRegion } from './routeRecommendations';

const item = (itemId: string, quantity = 1, droneUnitsPerCall = 1): PlanMaterial => ({
  itemId, name: itemId, quantity, acquisition: 'container', unitsPerAcquisition: 1, droneUnitsPerCall,
});
const regions: RouteRegion[] = [
  { id: 'a', name: '가 지역' }, { id: 'b', name: '나 지역' },
  { id: 'c', name: '다 지역' }, { id: 'd', name: '라 지역' },
  { id: 'e', name: '마 지역' },
].map((region, _, all) => ({ ...region, adjacentRegionIds: all.filter((other) => other.id !== region.id).map((other) => other.id) }));
const availability = new Map(regions.map((region, index) => [region.id, new Set([String(index)])]));

describe('route recommendations', () => {
  it('finds verified walking and hyperloop travel on every leg', () => {
    const map: RouteRegion[] = [
      { id: 'beach', name: '모래사장', adjacentRegionIds: ['forest'], hasHyperloop: false },
      { id: 'forest', name: '숲', adjacentRegionIds: ['beach'], hasHyperloop: false },
      { id: 'stream', name: '개울', adjacentRegionIds: [], hasHyperloop: true },
      { id: 'police', name: '경찰서', adjacentRegionIds: ['temple'], hasHyperloop: false,
        boundaryHyperloopRegionId: 'temple' },
      { id: 'temple', name: '절', adjacentRegionIds: ['police'], hasHyperloop: true },
    ];
    const loot = new Map(map.map((region) => [region.id, new Set(['x'])]));
    expect(evaluateOrderedRoute([item('x')], ['beach', 'stream'], loot, map)).toBeNull();
    expect(evaluateOrderedRoute([item('x')], ['beach', 'forest'], loot, map)).not.toBeNull();
    expect(evaluateOrderedRoute([item('x')], ['stream', 'beach'], loot, map)).not.toBeNull();
    expect(evaluateOrderedRoute([item('x')], ['police', 'beach'], loot, map)?.travelLegs[0])
      .toMatchObject({ viaRegionIds: ['temple'], method: 'walk-then-hyperloop' });
    expect(evaluateOrderedRoute([item('x')], ['police', 'temple', 'beach'], loot, map)).not.toBeNull();
    expect(evaluateOrderedRoute([item('x')], ['beach', 'forest', 'stream'], loot, map)).toBeNull();
    expect(evaluateOrderedRoute([item('x')], ['stream', 'beach', 'forest'], loot, map)).not.toBeNull();
    expect(evaluateOrderedRoute([item('x')], ['beach', 'forest'], loot)).toBeNull();
  });

  it('does not rank unreachable region orders even when they satisfy the materials', () => {
    const map: RouteRegion[] = [
      { id: 'beach', name: '모래사장', adjacentRegionIds: [], hasHyperloop: false },
      { id: 'stream', name: '개울', adjacentRegionIds: [], hasHyperloop: true },
    ];
    const loot = new Map([['beach', new Set(['x'])], ['stream', new Set(['y'])]]);
    const result = recommendRoutes([item('x'), item('y')], map, loot, 10, false);
    expect(result.map((route) => route.orderedRegionIds)).toEqual([['stream', 'beach']]);
  });
  it('requires an actual stop to leave Alley by hyperloop', () => {
    const map: RouteRegion[] = [
      { id: 'alley', name: '골목길', adjacentRegionIds: ['gas', 'temple'], hasHyperloop: false },
      { id: 'gas', name: '주유소', adjacentRegionIds: ['alley'], hasHyperloop: true },
      { id: 'temple', name: '절', adjacentRegionIds: ['alley'], hasHyperloop: true },
      { id: 'stream', name: '개울', adjacentRegionIds: [], hasHyperloop: true },
    ];
    const loot = new Map([['alley', new Set(['x'])], ['gas', new Set<string>()],
      ['temple', new Set<string>()], ['stream', new Set(['y'])]]);
    expect(evaluateOrderedRoute([item('x'), item('y')], ['alley', 'stream'], loot, map)?.travelLegs[0])
      .toMatchObject({ viaRegionIds: ['temple'], method: 'walk-then-hyperloop' });
    expect(evaluateOrderedRoute([item('x'), item('y')], ['stream', 'alley'], loot, map)).not.toBeNull();
    expect(evaluateOrderedRoute([item('x'), item('y')], ['alley', 'gas'], loot, map)).not.toBeNull();
    expect(evaluateOrderedRoute([item('x'), item('y')], ['alley', 'temple', 'stream'], loot, map)).not.toBeNull();
    const recommendations = recommendRoutes([item('x'), item('y')], map, loot, 20, false);
    expect(recommendations.some((route) => route.orderedRegionIds.join('|') === 'alley|stream')).toBe(true);
    expect(recommendations.some((route) => route.orderedRegionIds.join('|') === 'stream|alley')).toBe(true);
    const byId = new Map(map.map((region) => [region.id, region]));
    expect(recommendations.every((route) => route.travelLegs.every((leg) => {
      const path = [leg.fromRegionId, ...leg.viaRegionIds];
      return path.slice(0, -1).every((id, index) => byId.get(id)?.adjacentRegionIds?.includes(path[index + 1]));
    }))).toBe(true);
  });

  it('evaluates both orders of two regions and all six orders of three regions', () => {
    const data = new Map(regions.slice(0, 3).map((region) => [region.id, new Set(['x'])]));
    const candidates = recommendRoutes([item('x')], regions.slice(0, 3), data, 20);
    expect(candidates.filter((route) => route.orderedRegionIds.length === 2)).toHaveLength(6);
    expect(candidates.filter((route) => route.orderedRegionIds.length === 3)).toHaveLength(6);
    expect(candidates.filter((route) => route.orderedRegionIds.length === 3)
      .map((route) => route.orderedRegionIds.join('|'))).toHaveLength(6);
  });

  it('allows multiple walking stops and never gathers materials at travel-only stops', () => {
    const map: RouteRegion[] = [
      { id: 'start', name: '시작', adjacentRegionIds: ['via1'] },
      { id: 'via1', name: '경유 1', adjacentRegionIds: ['via2'] },
      { id: 'via2', name: '경유 2', adjacentRegionIds: ['goal'] },
      { id: 'goal', name: '도착', adjacentRegionIds: [] },
    ];
    const loot = new Map([
      ['start', new Set(['x'])], ['via1', new Set(['y'])],
      ['via2', new Set(['z'])], ['goal', new Set(['w'])],
    ]);
    const route = evaluateOrderedRoute([item('x'), item('y'), item('z'), item('w')],
      ['start', 'goal'], loot, map);
    expect(route).toBeNull();
    const withOneMissing = evaluateOrderedRoute([item('x'), item('y'), item('w')],
      ['start', 'goal'], loot, map);
    expect(withOneMissing).toMatchObject({ orderedRegionIds: ['start', 'goal'], droneMaterialId: 'y',
      maxViaRegions: 2, totalViaRegions: 2,
      travelLegs: [{ viaRegionIds: ['via1', 'via2'], method: 'walk' }] });
  });

  it('does not pass through a later farming region before its turn', () => {
    const map: RouteRegion[] = [
      { id: 'a', name: '가', adjacentRegionIds: ['c'] },
      { id: 'b', name: '나', adjacentRegionIds: ['c'] },
      { id: 'c', name: '다', adjacentRegionIds: ['b'] },
    ];
    const loot = new Map(map.map((region) => [region.id, new Set(['x'])]));
    expect(evaluateOrderedRoute([item('x')], ['a', 'b', 'c'], loot, map)).toBeNull();
    expect(evaluateOrderedRoute([item('x')], ['a', 'c', 'b'], loot, map)).not.toBeNull();
  });

  it('ranks direct travel before travel with a stop at equal region and drone counts', () => {
    const map: RouteRegion[] = [
      { id: 'a', name: '가', adjacentRegionIds: ['v'] },
      { id: 'b', name: '나', adjacentRegionIds: ['a'] },
      { id: 'v', name: '경유', adjacentRegionIds: [], hasHyperloop: true },
    ];
    const loot = new Map([['a', new Set(['x'])], ['b', new Set(['y'])], ['v', new Set<string>()]]);
    const pairs = recommendRoutes([item('x'), item('y')], map, loot, 20, false)
      .filter((route) => route.orderedRegionIds.length === 2);
    expect(pairs[0]).toMatchObject({ orderedRegionIds: ['b', 'a'], maxViaRegions: 0 });
    expect(pairs.find((route) => route.orderedRegionIds.join('|') === 'a|b'))
      .toMatchObject({ maxViaRegions: 1, totalViaRegions: 1 });
  });

  it('prioritizes the worst leg, then the total number of travel-only stops', () => {
    const map: RouteRegion[] = [
      { id: 'a', name: '가', adjacentRegionIds: ['v1', 'w1'] },
      { id: 'b', name: '나', adjacentRegionIds: ['v2'] },
      { id: 'c', name: '다', adjacentRegionIds: ['b', 'a'] },
      { id: 'v1', name: '경유 1', adjacentRegionIds: ['b'] },
      { id: 'v2', name: '경유 2', adjacentRegionIds: ['c'] },
      { id: 'w1', name: '경유 3', adjacentRegionIds: ['w2'] },
      { id: 'w2', name: '경유 4', adjacentRegionIds: ['c'] },
    ];
    const loot = new Map(map.map((region) => [region.id,
      new Set(region.id === 'a' ? ['x'] : region.id === 'b' ? ['y'] : region.id === 'c' ? ['z'] : [])]));
    const triples = recommendRoutes([item('x'), item('y'), item('z')], map, loot, 100, false)
      .filter((route) => route.orderedRegionIds.length === 3);
    const position = (order: string) => triples.findIndex((route) => route.orderedRegionIds.join('|') === order);
    expect(triples[position('a|b|c')]).toMatchObject({ maxViaRegions: 1, totalViaRegions: 2 });
    expect(triples[position('b|c|a')]).toMatchObject({ maxViaRegions: 1, totalViaRegions: 1 });
    expect(triples[position('a|c|b')]).toMatchObject({ maxViaRegions: 2, totalViaRegions: 2 });
    expect(position('b|c|a')).toBeLessThan(position('a|b|c'));
    expect(position('a|b|c')).toBeLessThan(position('a|c|b'));
  });

  it('scores newly available material types rather than their required units', () => {
    const map: RouteRegion[] = [
      { id: 'a', name: '가', adjacentRegionIds: ['b'] },
      { id: 'b', name: '나', adjacentRegionIds: ['a'] },
    ];
    const loot = new Map([['a', new Set(['x'])], ['b', new Set(['y', 'z'])]]);
    const pairs = recommendRoutes([item('x', 10), item('y'), item('z')], map, loot, 10, false)
      .filter((route) => route.orderedRegionIds.length === 2);
    expect(pairs[0]).toMatchObject({ orderedRegionIds: ['b', 'a'], earlyMaterialTypes: [2, 1] });
  });
  it('recommends with a partial build and changes results when requirements change', () => {
    const first = recommendRoutes([item('0')], regions, availability);
    const second = recommendRoutes([item('1')], regions, availability);
    expect(first[0].orderedRegionIds).toEqual(['a']);
    expect(second[0].orderedRegionIds).toEqual(['b']);
    expect(recommendRoutes([], regions, availability)).toEqual([]);
  });

  it('allows at most three regions and one drone call', () => {
    const four = recommendRoutes([item('0'), item('1'), item('2'), item('3')], regions, availability);
    expect(four.length).toBeGreaterThan(0);
    expect(four.every((route) => route.orderedRegionIds.length <= 3 && route.droneCalls <= 1)).toBe(true);
    expect(four.every((route) => route.orderedRegionIds.length === 3 && route.droneCalls === 1)).toBe(true);
    expect(recommendRoutes([item('0'), item('1'), item('2'), item('3'), item('4')], regions, availability)).toEqual([]);
    expect(evaluateOrderedRoute([item('0')], ['a', 'b', 'c', 'd'], availability)).toBeNull();
  });

  it('accepts exactly one drone bundle and rejects a greater shortfall', () => {
    const onlyA = new Map([['a', new Set(['present'])]]);
    expect(evaluateOrderedRoute([item('present'), item('missing', 2, 2)], ['a'], onlyA))
      .toMatchObject({ droneCalls: 1, droneMaterialId: 'missing' });
    expect(evaluateOrderedRoute([item('present'), item('missing', 3, 2)], ['a'], onlyA)).toBeNull();
    expect(evaluateOrderedRoute([item('present'), item('missing', 1, 1), item('another')], ['a'], onlyA)).toBeNull();
    expect(evaluateOrderedRoute([item('present'), item('missing', 1, 0)], ['a'], onlyA)).toBeNull();
  });

  it('sorts by region count before drone count, then favors zero drones within that count', () => {
    const twoAreas = regions.slice(0, 2);
    const data = new Map([['a', new Set(['x'])], ['b', new Set(['y'])]]);
    const result = recommendRoutes([item('x'), item('y')], twoAreas, data);
    expect(result.map((route) => [route.orderedRegionIds.length, route.droneCalls])).toEqual([[1, 1], [1, 1], [2, 0], [2, 0]]);
    const withCombined = recommendRoutes([item('x'), item('y')], [...twoAreas, { id: 'c', name: '다 지역' }],
      new Map([...data, ['c', new Set(['x', 'y'])]]));
    expect(withCombined[0]).toMatchObject({ orderedRegionIds: ['c'], droneCalls: 0 });
  });

  it('scores required units in the first obtainable region without double counting', () => {
    const data = new Map([['a', new Set(['x'])], ['b', new Set(['x', 'y'])]]);
    const materials = [item('x', 2), item('y')];
    expect(evaluateOrderedRoute(materials, ['a', 'b'], data, regions)?.earlyMaterialUnits).toEqual([2, 1]);
    expect(evaluateOrderedRoute(materials, ['b', 'a'], data, regions)?.earlyMaterialUnits).toEqual([3, 0]);
    const result = recommendRoutes(materials, regions.slice(0, 2), data);
    expect(result.find((route) => route.orderedRegionIds.length === 2)?.orderedRegionIds).toEqual(['b', 'a']);
  });

  it('keeps every order per combination and breaks equal scores by Korean area name', () => {
    const data = new Map([['a', new Set(['x'])], ['b', new Set(['x'])]]);
    const result = recommendRoutes([item('x')], regions.slice(0, 2), data);
    expect(result.map((route) => route.orderedRegionIds)).toEqual([['a'], ['b'], ['a', 'b'], ['b', 'a']]);
    expect(result).toHaveLength(4);
  });

  it('limits the returned list to ten distinct ordered routes', () => {
    const availableEverywhere = new Map(regions.map((region) => [region.id, new Set(['x'])]));
    const result = recommendRoutes([item('x')], regions, availableEverywhere);
    expect(result).toHaveLength(10);
    expect(new Set(result.map((route) => route.orderedRegionIds.join('|'))).size).toBe(10);
  });

  it('filters drone routes from all candidates before selecting the top twenty', () => {
    const manyRegions = Array.from({ length: 24 }, (_, index) => ({ id: `r${index}`, name: `지역 ${index}` }))
      .map((region, _, all) => ({ ...region, adjacentRegionIds: all.filter((other) => other.id !== region.id)
        .map((other) => other.id) }));
    const data = new Map(manyRegions.map((region, index) => [region.id, new Set([index < 12 ? 'x' : 'y'])]));
    const result = recommendRoutes([item('x'), item('y')], manyRegions, data, 20, false);
    expect(result).toHaveLength(20);
    expect(result.every((route) => route.droneCalls === 0 && route.orderedRegionIds.length === 2)).toBe(true);
  });

});
