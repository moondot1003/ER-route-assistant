import type { GameData } from '../domain/models';

interface Props { data: GameData; usingFallback: boolean }

export function DataStatusNotice({ data, usingFallback }: Props) {
  if (usingFallback) return <p className="data-status data-status--fallback" role="alert">공식 데이터를 불러오지 못해 로컬 시연 데이터를 사용 중입니다.</p>;
  if (data.metadata.patchVersion) return <p className="data-status">게임 데이터 {data.metadata.patchVersion}</p>;
  return null;
}
