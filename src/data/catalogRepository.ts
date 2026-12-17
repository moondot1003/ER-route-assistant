import type { GameData } from '../domain/models';
import { localSnapshot } from './localSnapshot';

export interface GameDataProvider {
  loadGameData(): Promise<GameData>;
}

export const localSnapshotProvider: GameDataProvider = {
  async loadGameData() {
    return localSnapshot;
  },
};
