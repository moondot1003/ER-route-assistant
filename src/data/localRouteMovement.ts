/** User-confirmed hyperloop departure access. Alley has no directly usable device despite the Area flag.
 * Police station requires entering Temple first.
 * Fire station is marked as an origin because the live Area table also assigns its boundary device there.
 * Unlisted walking connections remain unknown in the local fallback.
 */
const confirmedOrigins = new Set([
  'gas-station', 'temple', 'school', 'fire-station', 'hotel', 'stream', 'hospital',
  'chapel', 'factory', 'barge', 'forest', 'uptown',
]);
const confirmedBorders: Record<string, string[]> = {
  'fire-station': ['school'], school: ['fire-station'],
  'police-station': ['temple'], temple: ['police-station'],
};

export function hasVerifiedHyperloopDeparture(regionId: string): boolean {
  return confirmedOrigins.has(regionId);
}

export function localRouteMovement(regionId: string) {
  return {
    adjacentRegionIds: confirmedBorders[regionId] ?? [],
    ...(hasVerifiedHyperloopDeparture(regionId) ? { hasHyperloop: true } : {}),
    ...(regionId === 'police-station' ? { boundaryHyperloopRegionId: 'temple' } : {}),
  };
}
