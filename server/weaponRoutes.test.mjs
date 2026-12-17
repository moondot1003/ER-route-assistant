import { describe, expect, it, vi } from 'vitest';
import { normalizeWeaponRoutePage, findWeaponRouteById } from './weaponRoutes.mjs';
import { createOfficialApi } from './officialApi.mjs';

const entry = (id, overrides = {}) => ({ recommendWeaponRoute: {
  id, title: `루트 ${id}`, characterCode: 6, weaponType: 8,
  weaponCodes: '[9,15,16,17,18]', paths: '[10,20]', remoteTransferItemCodes: '[8]',
  tacticalSkillGroupCode: 60, traitCodes: '[7000601,7010501]',
  lateGameItemCodes: '{"0":[9,15,16,17,18],"1":[19]}', ...overrides,
}, recommendWeaponRouteDesc: { recommendWeaponRouteId: id, skillPath: 't,q,w,e,r' } });

describe('bounded official weapon route access', () => {
  it('parses JSON-encoded fields and rejects malformed pages', () => {
    expect(normalizeWeaponRoutePage({ result: [entry(123)], next: 456 })).toEqual({
      routes: [{ id: 123, title: '루트 123', characterCode: 6, weaponType: 8,
        weaponCodes: [9, 15, 16, 17, 18], paths: [10, 20], remoteTransferItemCodes: [8],
        tacticalSkillGroupCode: 60, traitCodes: [7000601, 7010501],
        lateGameItemCodes: { '0': [9, 15, 16, 17, 18], '1': [19] }, skillPath: 't,q,w,e,r' }], next: 456,
    });
    expect(() => normalizeWeaponRoutePage({ result: [entry(123, { paths: '{bad' })], next: null })).toThrow('invalid-route-paths');
    expect(() => normalizeWeaponRoutePage({ result: [entry(123, { weaponCodes: '[9]' })], next: null })).toThrow('invalid-route-entry');
    expect(() => normalizeWeaponRoutePage({ result: [entry(123, { lateGameItemCodes: '{bad' })], next: null })).toThrow('invalid-route-late-items');
    expect(() => normalizeWeaponRoutePage({ result: [entry(123), entry(123)], next: null })).toThrow('duplicate-route-id');
  });

  it('finds only the exact ID within two pages and stops for absent IDs', async () => {
    const first = normalizeWeaponRoutePage({ result: [entry(123)], next: 900 });
    const second = normalizeWeaponRoutePage({ result: [entry(456)], next: 800 });
    const load = vi.fn(async (next) => next === null ? first : second);
    expect(await findWeaponRouteById(load, 456)).toMatchObject({ route: { id: 456 }, pagesSearched: 2 });
    expect(load.mock.calls.map(([cursor]) => cursor)).toEqual([null, 900]);
    load.mockClear();
    expect(await findWeaponRouteById(load, 999)).toEqual({ route: null, pagesSearched: 2 });
    expect(load).toHaveBeenCalledTimes(2);
    await expect(findWeaponRouteById(load, 0)).rejects.toThrow('invalid-route-search');
  });

  it('checks both HTTP and response code without retrying route failures', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ code: 200, result: [entry(123)], next: null }));
    const api = createOfficialApi({ fetchImpl, readKey: async () => 'test-key', intervalMs: 0 });
    expect(await api.findRouteById(123)).toMatchObject({ route: { id: 123 }, pagesSearched: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0][0])).toContain('/v1/weaponRoutes/recommend');
    const bad = createOfficialApi({ fetchImpl: async () => Response.json({ code: 403, result: [] }),
      readKey: async () => 'test-key', intervalMs: 0 });
    await expect(bad.loadRoutePage()).rejects.toThrow('upstream-code-error');
  });
});
