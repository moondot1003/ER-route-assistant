import type { OfficialWeaponRoute } from './weaponRoutes';

export interface RoutePage { routes: OfficialWeaponRoute[]; next: number | null }

async function getJson(url: string, fetchImpl: typeof fetch): Promise<unknown> {
  const response = await fetchImpl(url, { cache: 'no-store' });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 404 && body && typeof body === 'object' &&
      'error' in body && body.error === 'route-not-in-search-range') {
      throw new Error('최근 2페이지의 추천 루트에서 해당 ID를 찾지 못했습니다.');
    }
    throw new Error(`루트 조회에 실패했습니다 (HTTP ${response.status}).`);
  }
  return body;
}

export async function fetchRouteById(id: number, fetchImpl: typeof fetch = fetch): Promise<OfficialWeaponRoute> {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('올바른 루트 ID를 입력하세요.');
  const body = await getJson(`/api/routes/${id}`, fetchImpl) as { route?: OfficialWeaponRoute };
  if (!body?.route || body.route.id !== id) throw new Error('요청한 루트 ID와 응답이 일치하지 않습니다.');
  return body.route;
}

export async function fetchRoutePage(next: number | null, fetchImpl: typeof fetch = fetch): Promise<RoutePage> {
  if (next !== null && (!Number.isSafeInteger(next) || next < 1)) throw new Error('잘못된 페이지 번호입니다.');
  const url = next === null ? '/api/routes/recommend' : `/api/routes/recommend?next=${next}`;
  const body = await getJson(url, fetchImpl) as RoutePage;
  if (!Array.isArray(body?.routes) || (body.next !== null && !Number.isSafeInteger(body.next))) {
    throw new Error('추천 루트 응답 형식이 올바르지 않습니다.');
  }
  return body;
}
