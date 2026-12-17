import { ApiError } from './officialApi.mjs';

const positiveId = (value) => Number.isSafeInteger(value) && value > 0;

function integerArray(value, field) {
  let parsed;
  try { parsed = JSON.parse(value); }
  catch { throw new ApiError(`invalid-route-${field}`); }
  if (!Array.isArray(parsed) || !parsed.every(positiveId)) throw new ApiError(`invalid-route-${field}`);
  return parsed;
}

export function normalizeWeaponRoutePage(body) {
  if (!Array.isArray(body?.result) || body.result.length > 100 ||
    (body.next != null && !positiveId(body.next))) throw new ApiError('invalid-route-page');
  const routes = body.result.map((entry) => {
    const route = entry?.recommendWeaponRoute;
    if (!route || !positiveId(route.id) || typeof route.title !== 'string' ||
      !positiveId(route.characterCode) || !positiveId(route.weaponType)) throw new ApiError('invalid-route-entry');
    const weaponCodes = integerArray(route.weaponCodes, 'equipment');
    const paths = integerArray(route.paths, 'paths');
    const remoteTransferItemCodes = integerArray(route.remoteTransferItemCodes, 'drone-items');
    const traitCodes = integerArray(route.traitCodes, 'traits');
    let lateGameItemCodes;
    try { lateGameItemCodes = JSON.parse(route.lateGameItemCodes); }
    catch { throw new ApiError('invalid-route-late-items'); }
    if (!lateGameItemCodes || typeof lateGameItemCodes !== 'object' || Array.isArray(lateGameItemCodes) ||
      !Object.entries(lateGameItemCodes).every(([key, values]) => /^\d+$/.test(key) &&
        Array.isArray(values) && values.every(positiveId))) throw new ApiError('invalid-route-late-items');
    const skillPath = entry?.recommendWeaponRouteDesc?.skillPath;
    if (weaponCodes.length !== 5 || paths.length === 0 || paths.length > 20 ||
      new Set(paths).size !== paths.length || remoteTransferItemCodes.length > 20 ||
      traitCodes.length > 20 || !positiveId(route.tacticalSkillGroupCode) ||
      (skillPath != null && typeof skillPath !== 'string')) throw new ApiError('invalid-route-entry');
    return { id: route.id, title: route.title, characterCode: route.characterCode,
      weaponType: route.weaponType, weaponCodes, paths, remoteTransferItemCodes,
      tacticalSkillGroupCode: route.tacticalSkillGroupCode, traitCodes, lateGameItemCodes,
      skillPath: skillPath ?? '' };
  });
  if (new Set(routes.map((route) => route.id)).size !== routes.length) throw new ApiError('duplicate-route-id');
  return { routes, next: body.next ?? null };
}

export async function findWeaponRouteById(loadPage, id, maxPages = 2) {
  if (!positiveId(id) || !Number.isSafeInteger(maxPages) || maxPages < 1 || maxPages > 2) throw new ApiError('invalid-route-search', 400);
  let next = null;
  const seen = new Set();
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await loadPage(next);
    const match = result.routes.find((route) => route.id === id);
    if (match) return { route: match, pagesSearched: page };
    if (!result.next || result.routes.length === 0 || seen.has(result.next)) return { route: null, pagesSearched: page };
    seen.add(result.next);
    next = result.next;
  }
  return { route: null, pagesSearched: maxPages };
}
