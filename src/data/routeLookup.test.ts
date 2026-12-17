import { describe, expect, it, vi } from 'vitest';
import { fetchRouteById, fetchRoutePage } from './routeLookup';

const response = (body: unknown, status = 200) => vi.fn(async () => Response.json(body, { status })) as unknown as typeof fetch;

describe('route lookup client', () => {
  it('accepts an exact ID and does not accept another returned route', async () => {
    const route = { id: 123, title: '실험 루트' };
    expect(await fetchRouteById(123, response({ route }))).toEqual(route);
    await expect(fetchRouteById(123, response({ route: { ...route, id: 456 } })))
      .rejects.toThrow('일치하지 않습니다');
  });

  it('reports bounded misses and API failures before a build can be applied', async () => {
    await expect(fetchRouteById(123, response({ error: 'route-not-in-search-range' }, 404)))
      .rejects.toThrow('최근 2페이지');
    await expect(fetchRouteById(123, response({ error: 'upstream-http-error' }, 502)))
      .rejects.toThrow('HTTP 502');
    await expect(fetchRouteById(123, response({ route: null }))).rejects.toThrow('일치하지 않습니다');
    await expect(fetchRouteById(0, response({ route: null }))).rejects.toThrow('올바른 루트 ID');
  });

  it('requests only the selected recommendation page', async () => {
    const mock = response({ routes: [], next: 456 });
    expect(await fetchRoutePage(null, mock)).toEqual({ routes: [], next: 456 });
    expect(await fetchRoutePage(456, mock)).toEqual({ routes: [], next: 456 });
    expect(vi.mocked(mock).mock.calls.map(([url]) => url)).toEqual([
      '/api/routes/recommend', '/api/routes/recommend?next=456',
    ]);
    await expect(fetchRoutePage(null, response({ routes: 'bad', next: null })))
      .rejects.toThrow('응답 형식');
  });
});
