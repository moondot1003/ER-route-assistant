import { describe, expect, it, vi } from 'vitest';
import { localSnapshot } from './localSnapshot';
import { loadGameDataWithFallback, type GameDataProvider } from './catalogRepository';

describe('game data loading', () => {
  it('uses the official result without touching the fallback provider', async () => {
    const official: GameDataProvider = { loadGameData: vi.fn(async () => ({ ...localSnapshot,
      metadata: { ...localSnapshot.metadata, source: 'official-api' as const } })) };
    const fallback: GameDataProvider = { loadGameData: vi.fn(async () => localSnapshot) };
    expect(await loadGameDataWithFallback(official, fallback)).toMatchObject({ usingFallback: false,
      data: { metadata: { source: 'official-api' } } });
    expect(fallback.loadGameData).not.toHaveBeenCalled();
  });

  it('uses local data only after an official failure', async () => {
    const official: GameDataProvider = { loadGameData: vi.fn(async () => { throw Error('API unavailable'); }) };
    const fallback: GameDataProvider = { loadGameData: vi.fn(async () => localSnapshot) };
    expect(await loadGameDataWithFallback(official, fallback)).toEqual({ data: localSnapshot, usingFallback: true });
    expect(fallback.loadGameData).toHaveBeenCalledTimes(1);
  });
});
