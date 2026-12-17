import type { GameData } from '../domain/models';
import { localSnapshot } from './localSnapshot';
import { createOfficialCatalog, type OfficialProjection } from './officialCatalog';

export interface GameDataProvider {
  loadGameData(): Promise<GameData>;
}

export const localSnapshotProvider: GameDataProvider = {
  async loadGameData() {
    return localSnapshot;
  },
};

export const officialApiProvider: GameDataProvider = {
  async loadGameData() {
    const response = await fetch('/api/game-data', { cache: 'no-store' });
    if (!response.ok) {
      const body: { error?: string } = await response.json().catch(() => ({}));
      throw new Error(body.error ?? `공식 API 조회 실패 (HTTP ${response.status})`);
    }
    return createOfficialCatalog(await response.json() as OfficialProjection);
  },
};
