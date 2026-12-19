import { describe, expect, it, vi } from 'vitest';
import { ApiError, createOfficialApi, projectOfficialData } from './officialApi.mjs';

function rows() {
  return {
    Character: [{ code: 1, attackPower: 36, maxHp: 940 }],
    CharacterLevelUpStat: [{ code: 1, attackPower: 4.7, maxHp: 95 }],
    CharacterMastery: [{ code: 1, weapon1: 'OneHandSword' }],
    MasteryStat: [{ characterCode: 1, type: 'OneHandSword', firstOption: 'AttackSpeedRatio',
      firstOptionSection1Value: 0.027, firstOptionSection2Value: 0.027,
      firstOptionSection3Value: 0.027, firstOptionSection4Value: 0.027 }],
    WeaponTypeInfo: [{ type: 'OneHandSword', attackSpeed: 0.63 }],
    ItemWeapon: [{ code: 100, modeType: 0, itemGrade: 'Epic', weaponType: 'OneHandSword', makeMaterial1: 200, makeMaterial2: 0, initialCount: 1, attackPower: 12 }],
    ItemArmor: [{ code: 400, modeType: '4,7', itemGrade: 'Epic' }], ItemMisc: [{ code: 200, modeType: 0, itemGrade: 'Common' }],
    ItemSpecial: [{ code: 300, modeType: '4,7', itemGrade: 'Epic' }], ItemConsumable: [{ code: 500, modeType: '4,7' }],
    Trait: [{ code: 7000601, traitGroup: 'Havoc', traitType: 'Core', active: true },
      { code: 7000602, traitGroup: 'Cobalt', traitType: 'Cobalt', active: true },
      { code: 7000603, traitGroup: 'Havoc', traitType: 'Sub1', active: false }],
    TacticalSkillSetGroup: [{ group: 60, modeType: 0, icon: 'VSkillIcon_4000000', active: true },
      { group: 61, modeType: 0, icon: 'VSkillIcon_4000001', active: false }],
    Area: [{ code: 10, name: 'Harbor', areaType: 'Lumia', modeType: '1,2,3', isHyperLoopInstalled: false }],
    NearByArea: [{ areaCode: 10, nearByAreaCode: 20 }],
    ItemSpawn: [{ areaCode: 10, itemCode: 200, areaSpawnGroup: 1, dropCount: 8 }],
    NaviCollectAndHunt: [{ itemCode: 200, areaCodeList: '10' }],
  };
}
const localization = 'Character/Name/1┃재키\nItem/Name/100┃실험 무기\nItem/Name/200┃실험 재료\nArea/Name/Harbor┃항구\nTrait/Name/7000601┃실험 특성\nSkill/Group/Name/4000000┃실험 전술스킬';

function mockFetch(tables, options = {}) {
  const calls = [];
  const fetchImpl = vi.fn(async (url, init) => {
    calls.push({ url: String(url), key: init?.headers?.['x-api-key'] });
    if (options.httpStatus) return new Response('{}', { status: options.httpStatus });
    if (String(url).endsWith('/l10n.txt')) return new Response(localization);
    if (String(url).includes('/v1/l10n/Korean')) return Response.json({ code: 200, data: { l10Path: 'https://example.test/l10n.txt' } });
    const table = String(url).split('/').at(-1);
    return Response.json({ code: options.apiCode ?? 200, data: tables[table] });
  });
  return { fetchImpl, calls };
}

describe('official API request scope', () => {
  it('projects current items and excludes another mode without treating dropCount as quantity', () => {
    const projected = projectOfficialData(rows(), localization);
    expect(projected.characters[0]).toMatchObject({ code: 1, name: '재키', weapons: ['OneHandSword'] });
    expect(projected.characters[0].baseStats).toEqual({ attackPower: 36, maxHp: 940 });
    expect(projected.characters[0].levelGrowthStats).toEqual({ attackPower: 4.7, maxHp: 95 });
    expect(projected.characters[0].masteryBonuses[0]).toMatchObject({ weaponType: 'OneHandSword',
      options: [{ name: 'AttackSpeedRatio', value: 0.027 }], uniformSections: true });
    expect(projected.weaponTypeInfo).toEqual([{ weaponType: 'OneHandSword', baseAttackSpeed: 0.63 }]);
    expect(projected.items.map((item) => item.code)).toEqual([100, 200]);
    expect(projected.items[0].stats).toEqual({ attackPower: 12 });
    expect(projected.items[0].initialCount).toBe(1);
    expect(projected.tacticalSkills[0]).toMatchObject({ code: 60, iconKey: 'VSkillIcon_4000000', name: '실험 전술스킬' });
    expect(projected.traits[0]).toMatchObject({ code: 7000601, name: '실험 특성' });
    expect(projected.tacticalSkills).toHaveLength(1);
    expect(projected.traits).toHaveLength(1);
    expect(projected.spawns).toEqual([{ areaCode: 10, itemCode: 200, group: 1 }]);
    expect(projected.adjacentAreas).toEqual([]);
    expect(projected.gatheringAreas).toEqual([{ itemCode: 200, areaCodes: [10] }]);
  });
  it('excludes an unnamed item and marks its ingredient as unresolved', () => {
    const data = rows();
    data.ItemSpawn.push({ areaCode: 10, itemCode: 100, areaSpawnGroup: 2, dropCount: 1 });
    const projected = projectOfficialData(data, localization.replace('Item/Name/200┃실험 재료', ''));
    expect(projected.unavailableItemNames).toBe(1);
    expect(projected.items.map((item) => item.code)).toEqual([100]);
    expect(projected.items[0].hasUnresolvedIngredient).toBe(true);
  });
  it('does not treat different mastery section rates as a single per-level value', () => {
    const data = rows();
    data.MasteryStat[0].firstOptionSection2Value = 0.04;
    expect(projectOfficialData(data, localization).characters[0].masteryBonuses[0].uniformSections).toBe(false);
  });
  it('does not turn a missing mastery option into a verified zero bonus', () => {
    const data = rows();
    data.MasteryStat[0].firstOption = 'None';
    const bonus = projectOfficialData(data, localization).characters[0].masteryBonuses[0];
    expect(bonus.options).toEqual([]);
    expect(bonus.uniformSections).toBe(false);
  });
  it('keeps an explicit zero stat distinct from a missing field', () => {
    const data = rows();
    data.Character[0].skillAmp = 0;
    data.Character[0].attackSpeedLimit = 2.5;
    data.Character[0].attackSpeedMin = 0;
    data.Character[0].attackSpeedRatio = 0;
    data.CharacterLevelUpStat[0].skillAmp = 0;
    data.ItemWeapon[0].maxHp = 0;
    const projected = projectOfficialData(data, localization);
    expect(projected.characters[0].baseStats.skillAmp).toBe(0);
    expect(projected.characters[0].baseStats.attackSpeedLimit).toBe(2.5);
    expect(projected.characters[0].baseStats.attackSpeedMin).toBe(0);
    expect(projected.characters[0].baseStats.attackSpeedRatio).toBe(0);
    expect(projected.characters[0].levelGrowthStats.skillAmp).toBe(0);
    expect(projected.items[0].stats).toMatchObject({ attackPower: 12, maxHp: 0 });
    expect('hpRegen' in projected.items[0].stats).toBe(false);
  });
  it('passes character regeneration and decimal equipment ratios without scaling or filling missing fields', () => {
    const data = rows();
    data.Character[0].hpRegen = 1.8;
    data.CharacterLevelUpStat[0].hpRegen = 0.09;
    data.ItemWeapon[0].hpRegen = 0;
    data.ItemWeapon[0].hpRegenRatio = 0.25;
    const projected = projectOfficialData(data, localization);
    expect(projected.characters[0].baseStats.hpRegen).toBe(1.8);
    expect(projected.characters[0].levelGrowthStats.hpRegen).toBe(0.09);
    expect(projected.items[0].stats).toMatchObject({ hpRegen: 0, hpRegenRatio: 0.25 });
    expect('hpRegenRatio' in projected.characters[0].baseStats).toBe(false);
  });
  it('shares only an active request and sends the key only to the API origin', async () => {
    const { fetchImpl, calls } = mockFetch(rows());
    const client = createOfficialApi({ fetchImpl, readKey: async () => 'private-key', intervalMs: 0 });
    const [first, second] = await Promise.all([client.load(), client.load()]);
    expect(first).toBe(second);
    expect(calls).toHaveLength(18);
    expect(calls.slice(0, -1).every((call) => call.key === 'private-key')).toBe(true);
    expect(calls.at(-1).key).toBeUndefined();
  });
  it.each([
    [401, undefined, 'authentication-failed'], [429, undefined, 'rate-limited'],
    [500, undefined, 'upstream-http-error'], [undefined, 403, 'upstream-code-error'],
  ])('rejects HTTP %s and API code %s', async (httpStatus, apiCode, kind) => {
    const { fetchImpl, calls } = mockFetch(rows(), { httpStatus, apiCode });
    const client = createOfficialApi({ fetchImpl, readKey: async () => 'private-key', intervalMs: 0 });
    await expect(client.load()).rejects.toMatchObject({ kind });
    expect(calls).toHaveLength(1);
  });
  it('rejects missing tables and localization', async () => {
    const data = rows();
    data.Character = [];
    const { fetchImpl } = mockFetch(data);
    await expect(createOfficialApi({ fetchImpl, readKey: async () => 'private-key', intervalMs: 0 }).load())
      .rejects.toMatchObject({ kind: 'invalid-Character' });
    expect(() => projectOfficialData(rows(), '')).toThrow(ApiError);
    expect(() => projectOfficialData(rows(), localization.replace('Character/Name/1┃재키', '')))
      .toThrowError('incomplete-character-data');
  });
  it('does not leak a missing key or retry endlessly', async () => {
    const { fetchImpl } = mockFetch(rows());
    const client = createOfficialApi({ fetchImpl, readKey: async () => { throw new Error('secret'); }, intervalMs: 0 });
    await expect(client.load()).rejects.toMatchObject({ kind: 'key-unavailable', message: 'key-unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
