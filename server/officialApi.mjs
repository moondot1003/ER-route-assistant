import { readFile } from 'node:fs/promises';
import { normalizeWeaponRoutePage, findWeaponRouteById } from './weaponRoutes.mjs';

const ORIGIN = 'https://open-api.bser.io';
const TABLES = ['Character', 'CharacterLevelUpStat', 'CharacterMastery', 'MasteryStat', 'WeaponTypeInfo', 'ItemWeapon', 'ItemArmor', 'ItemMisc', 'ItemSpecial', 'ItemConsumable', 'Area', 'NearByArea', 'ItemSpawn', 'NaviCollectAndHunt', 'Trait', 'TacticalSkillSetGroup'];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class ApiError extends Error {
  constructor(kind, status = 502) { super(kind); this.name = 'ApiError'; this.kind = kind; this.status = status; }
}

export function createOfficialApi({
  fetchImpl = fetch,
  readKey = () => readFile(process.env.ER_API_KEY_PATH ?? '/home/moonsylv/.config/er-route-assistant/api-key', 'utf8'),
  intervalMs = 1100,
} = {}) {
  let nextRequest = 0;
  let inFlight = null;
  let requestQueue = Promise.resolve();
  async function performRequest(url, authenticated = true, expectJson = true, payloadKey = 'data') {
    const delay = Math.max(0, nextRequest - Date.now());
    if (delay) await pause(delay);
    nextRequest = Date.now() + intervalMs;
    const headers = { Accept: expectJson ? 'application/json' : 'text/plain' };
    if (authenticated) {
      let key;
      try { key = (await readKey()).trim(); }
      catch { throw new ApiError('key-unavailable', 503); }
      if (!key) throw new ApiError('key-unavailable', 503);
      headers['x-api-key'] = key;
    }
    let response;
    try { response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30000) }); }
    catch { throw new ApiError('network-failure'); }
    if (response.status === 429) throw new ApiError('rate-limited', 503);
    if (response.status === 401 || response.status === 403) throw new ApiError('authentication-failed', 503);
    if (!response.ok) throw new ApiError('upstream-http-error');
    if (!expectJson) return response.text();
    let body;
    try { body = await response.json(); }
    catch { throw new ApiError('invalid-json'); }
    if (body?.code !== 200) throw new ApiError(body?.code === 429 ? 'rate-limited' : 'upstream-code-error');
    return payloadKey === null ? body : body[payloadKey];
  }
  function request(...args) {
    const pending = requestQueue.then(() => performRequest(...args));
    requestQueue = pending.catch(() => {});
    return pending;
  }
  async function load() {
    const tables = {};
    for (const table of TABLES) {
      const rows = await request(`${ORIGIN}/v2/data/${table}`);
      if (!Array.isArray(rows) || rows.length === 0) throw new ApiError(`invalid-${table}`);
      tables[table] = rows;
    }
    const localization = await request(`${ORIGIN}/v1/l10n/Korean`);
    if (typeof localization?.l10Path !== 'string') throw new ApiError('invalid-localization-path');
    const localizationUrl = new URL(localization.l10Path, ORIGIN);
    if (localizationUrl.protocol !== 'https:') throw new ApiError('invalid-localization-path');
    const lines = await request(localizationUrl, false, false);
    return projectOfficialData(tables, lines);
  }
  async function loadRoutePage(next = null) {
    if (next !== null && (!Number.isSafeInteger(next) || next < 1)) throw new ApiError('invalid-route-cursor', 400);
    const url = new URL(`${ORIGIN}/v1/weaponRoutes/recommend`);
    if (next !== null) url.searchParams.set('next', String(next));
    return normalizeWeaponRoutePage(await request(url, true, true, null));
  }
  return {
    load() {
      if (!inFlight) inFlight = load().finally(() => { inFlight = null; });
      return inFlight;
    },
    loadRoutePage,
    findRouteById(id) {
      return findWeaponRouteById(loadRoutePage, id);
    },
  };
}

const allowedMode = (value) => value === 0 || value === '0' || String(value).split(',').includes('2') || String(value).split(',').includes('3');
const numeric = (value) => Number.isInteger(value) && value > 0;

export function projectOfficialData(tables, localizationText) {
  const l10n = new Map();
  for (const line of localizationText.split(/\r?\n/)) {
    const at = line.indexOf('┃');
    if (at > 0) l10n.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  if (!l10n.size) throw new ApiError('invalid-localization');
  const mastery = new Map(tables.CharacterMastery.map((row) => [row.code, row]));
  const growth = new Map(tables.CharacterLevelUpStat.map((row) => [row.code, row]));
  const characterStatKeys = ['attackPower', 'defense', 'maxHp', 'hpRegen', 'attackSpeed', 'attackSpeedRatio',
    'attackSpeedLimit', 'attackSpeedMin', 'moveSpeed', 'skillAmp'];
  const projectStats = (row) => Object.fromEntries(characterStatKeys
    .filter((field) => typeof row?.[field] === 'number' && Number.isFinite(row[field]))
    .map((field) => [field, row[field]]));
  const masteryBonuses = tables.MasteryStat.filter((row) => numeric(row.characterCode)).map((row) => {
    const options = [1, 2, 3].map((index) => {
      const prefix = ['first', 'second', 'third'][index - 1];
      const values = [1, 2, 3, 4].map((section) => row[`${prefix}OptionSection${section}Value`]);
      return { name: row[`${prefix}Option`], value: values[0],
        uniform: values.every((value) => typeof value === 'number' && value === values[0]) };
    }).filter((option) => option.name && option.name !== 'None');
    return { characterCode: row.characterCode, weaponType: row.type, options,
      uniformSections: options.length > 0 && options.every((option) => option.uniform) };
  });
  const characters = tables.Character.map((row) => ({
    code: row.code, name: l10n.get(`Character/Name/${row.code}`),
    resource: typeof row.resource === 'string' ? row.resource : null,
    weapons: [1, 2, 3, 4].map((index) => mastery.get(row.code)?.[`weapon${index}`]).filter((value) => value && value !== 'None'),
    baseStats: projectStats(row), levelGrowthStats: projectStats(growth.get(row.code)),
    masteryBonuses: masteryBonuses.filter((entry) => entry.characterCode === row.code),
  }));
  const weaponTypeInfo = tables.WeaponTypeInfo.filter((row) => typeof row.type === 'string' &&
    typeof row.attackSpeed === 'number' && Number.isFinite(row.attackSpeed))
    .map((row) => ({ weaponType: row.type, baseAttackSpeed: row.attackSpeed }));
  const tacticalSkills = tables.TacticalSkillSetGroup.filter((row) => allowedMode(row.modeType) && row.active === true).map((row) => {
    const iconKey = typeof row.icon === 'string' ? row.icon : null;
    const skillGroup = /^VSkillIcon_(\d+)$/.exec(iconKey ?? '')?.[1];
    return { code: row.group, iconKey, name: skillGroup ? l10n.get(`Skill/Group/Name/${skillGroup}`) ?? null : null };
  });
  const traits = tables.Trait.filter((row) => row.active === true &&
    row.traitGroup !== 'Cobalt' && row.traitGroup !== 'None' &&
    ['Core', 'Sub1', 'Sub2'].includes(row.traitType)).map((row) => ({ code: row.code,
    name: l10n.get(`Trait/Name/${row.code}`) ?? null,
    group: row.traitGroup, type: row.traitType }));
  const itemRows = ['ItemWeapon', 'ItemArmor', 'ItemMisc', 'ItemSpecial', 'ItemConsumable']
    .flatMap((table) => tables[table].filter((row) => allowedMode(row.modeType)).map((row) => ({ ...row, table })));
  const namedItemCodes = new Set(itemRows.filter((row) => numeric(row.code) && l10n.has(`Item/Name/${row.code}`)).map((row) => row.code));
  const statKeys = [
    'attackPower', 'attackPowerByLv', 'defense', 'defenseByLv', 'skillAmp', 'skillAmpByLevel',
    'skillAmpRatio', 'skillAmpRatioByLevel', 'adaptiveForce', 'adaptiveForceByLevel',
    'maxHp', 'maxHpByLv', 'hpRegen', 'hpRegenRatio', 'attackSpeedRatio', 'attackSpeedRatioByLv',
    'criticalStrikeChance', 'criticalStrikeDamage', 'cooldownReduction', 'cooldownLimit',
    'preventCriticalStrikeDamaged', 'lifeSteal', 'normalLifeSteal', 'skillLifeSteal',
    'moveSpeed', 'moveSpeedRatio', 'moveSpeedOutOfCombat', 'sightRange', 'attackRange',
    'increaseBasicAttackDamage', 'increaseBasicAttackDamageByLv', 'increaseBasicAttackDamageRatio',
    'increaseBasicAttackDamageRatioByLv', 'preventBasicAttackDamaged', 'preventBasicAttackDamagedByLv',
    'preventBasicAttackDamagedRatio', 'preventBasicAttackDamagedRatioByLv', 'preventSkillDamaged',
    'preventSkillDamagedByLv', 'preventSkillDamagedRatio', 'preventSkillDamagedRatioByLv',
    'penetrationDefense', 'penetrationDefenseRatio', 'slowResistRatio', 'hpHealedIncreaseRatio',
    'healerGiveHpHealRatio', 'uniqueAttackRange', 'uniqueHpHealedIncreaseRatio',
    'uniqueCooldownLimit', 'uniqueTenacity', 'uniqueMoveSpeed', 'uniquePenetrationDefense',
    'uniquePenetrationDefenseRatio', 'uniqueLifeSteal', 'uniqueSkillAmpRatio',
    'ultCooldownReduction', 'weaponCooldownReduction', 'tacticalCooldownReduction',
  ];
  const items = itemRows.filter((row) => namedItemCodes.has(row.code)).map((row) => ({
    code: row.code, name: l10n.get(`Item/Name/${row.code}`), kind: row.table,
    grade: row.itemGrade, slot: row.armorType ?? (row.table === 'ItemWeapon' ? 'Weapon' : null),
    weaponType: row.weaponType ?? null,
    ingredients: [row.makeMaterial1, row.makeMaterial2].filter((code) => numeric(code) && namedItemCodes.has(code)),
    hasUnresolvedIngredient: [row.makeMaterial1, row.makeMaterial2].some((code) => numeric(code) && !namedItemCodes.has(code)),
    initialCount: numeric(row.initialCount) ? row.initialCount : null,
    stats: Object.fromEntries(statKeys.filter((key) => typeof row[key] === 'number' && Number.isFinite(row[key]))
      .map((key) => [key, row[key]])),
  }));
  const validItems = new Set(items.map((row) => row.code));
  const areas = tables.Area.filter((row) => row.areaType === 'Lumia' && allowedMode(row.modeType))
    .map((row) => ({ code: row.code, name: l10n.get(`Area/Name/${row.name}`), apiName: row.name, hasHyperloop: row.isHyperLoopInstalled }));
  if (characters.some((row) => !numeric(row.code) || !row.name || row.weapons.length === 0)) throw new ApiError('incomplete-character-data');
  if (items.some((row) => !numeric(row.code) || !row.name)) throw new ApiError('incomplete-item-data');
  if (areas.some((row) => !numeric(row.code) || !row.name)) throw new ApiError('incomplete-area-data');
  if (new Set(items.map((row) => row.code)).size !== items.length) throw new ApiError('duplicate-item-code');
  const areaCodes = new Set(areas.map((row) => row.code));
  const adjacentAreas = tables.NearByArea.filter((row) => areaCodes.has(row.areaCode) && areaCodes.has(row.nearByAreaCode))
    .map((row) => ({ areaCode: row.areaCode, nearByAreaCode: row.nearByAreaCode }));
  const gatheringAreas = tables.NaviCollectAndHunt.filter((row) => numeric(row.itemCode) && validItems.has(row.itemCode))
    .map((row) => ({ itemCode: row.itemCode, areaCodes: String(row.areaCodeList).split(',').map(Number)
      .filter((code) => areaCodes.has(code)) }));
  const spawns = tables.ItemSpawn.filter((row) => areaCodes.has(row.areaCode) && validItems.has(row.itemCode))
    .map((row) => ({ areaCode: row.areaCode, itemCode: row.itemCode, group: row.areaSpawnGroup }));
  if (characters.length < 1 || items.length < 1 || areas.length < 1 || spawns.length < 1) throw new ApiError('incomplete-official-data');
  return { characters, weaponTypeInfo, items, areas, adjacentAreas, gatheringAreas, spawns, tacticalSkills, traits,
    unavailableItemNames: itemRows.length - namedItemCodes.size,
    fetchedAt: new Date().toISOString() };
}
