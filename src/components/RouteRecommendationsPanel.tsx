import type { RouteRecommendation, RouteRegion } from '../domain/routeRecommendations';
import { routesMatch } from '../domain/activeRoute';

interface Props {
  recommendations: readonly RouteRecommendation[];
  regions: readonly RouteRegion[];
  hasSelection: boolean;
  activeRoute: readonly string[];
  includeDroneRoutes: boolean;
  onIncludeDroneRoutesChange: (include: boolean) => void;
  onSelectRoute: (orderedRegionIds: string[]) => void;
  error?: string;
}

export function RouteRecommendationsPanel({ recommendations, regions, hasSelection, activeRoute,
  includeDroneRoutes, onIncludeDroneRoutesChange, onSelectRoute, error }: Props) {
  const names = new Map(regions.map((region) => [region.id, region.name]));
  return <section className="panel route-panel" aria-labelledby="route-title">
    <div className="section-heading"><h2 id="route-title">추천 루트</h2></div>
    <label className="route-filter"><input type="checkbox" checked={includeDroneRoutes}
      onChange={(event) => onIncludeDroneRoutesChange(event.target.checked)} /> 드론 호출 포함</label>
    {error ? <p role="alert" className="materials-error">루트를 계산할 수 없습니다: {error}</p>
      : !hasSelection ? <p className="materials-empty">장비를 선택하면 추천 루트가 표시됩니다.</p>
        : recommendations.length === 0 ? <p className="materials-empty">조건에 맞는 루트가 없습니다.</p>
          : <ol className="route-list">
            {recommendations.slice(0, 20).map((route, index) => <li key={route.orderedRegionIds.join('|')}>
              <button type="button" className={`route-row${routesMatch(activeRoute, route.orderedRegionIds) ? ' route-row--active' : ''}`}
                aria-pressed={routesMatch(activeRoute, route.orderedRegionIds)}
                onClick={() => onSelectRoute([...route.orderedRegionIds])}>
                <span className="route-rank">{index + 1}</span>
                <span className="route-areas">{route.orderedRegionIds.map((id) => names.get(id) ?? id).join(' → ')}</span>
                <span className="route-meta">{route.orderedRegionIds.length}지역 · 드론 {route.droneCalls}회{route.droneMaterialName ? ` · ${route.droneMaterialName}` : ''}</span>
                {route.travelLegs.some((leg) => leg.viaRegionIds.length > 0) && <span className="route-travel">
                  {route.travelLegs.filter((leg) => leg.viaRegionIds.length > 0).map((leg) =>
                    `${names.get(leg.fromRegionId) ?? leg.fromRegionId} → ${names.get(leg.toRegionId) ?? leg.toRegionId}: ` +
                    `${leg.viaRegionIds.map((id) => names.get(id) ?? id).join(' → ')} 경유 · ` +
                    (leg.method === 'walk-then-hyperloop' ? '도보 후 하이퍼루프' : '도보')).join(' / ')}
                </span>}
              </button>
            </li>)}
          </ol>}
  </section>;
}
