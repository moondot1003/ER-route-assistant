import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { localSnapshot } from '../data/localSnapshot';
import { DataStatusNotice } from './DataStatusNotice';

describe('data status notice', () => {
  it('shows no banner or invented version when official patch version is unknown', () => {
    const data = { ...localSnapshot, metadata: { ...localSnapshot.metadata, source: 'official-api' as const,
      patchVersion: null } };
    expect(renderToStaticMarkup(createElement(DataStatusNotice, { data, usingFallback: false }))).toBe('');
  });

  it('shows only a verified game-data version when present', () => {
    const data = { ...localSnapshot, metadata: { ...localSnapshot.metadata, source: 'official-api' as const,
      patchVersion: 'verified-version' } };
    const html = renderToStaticMarkup(createElement(DataStatusNotice, { data, usingFallback: false }));
    expect(html).toContain('게임 데이터 verified-version');
    expect(html).not.toContain('다시 조회');
  });

  it('briefly identifies local fallback without calling it current official data', () => {
    const html = renderToStaticMarkup(createElement(DataStatusNotice, { data: localSnapshot, usingFallback: true }));
    expect(html).toContain('role="alert"');
    expect(html).toContain('로컬 시연 데이터');
    expect(html).not.toContain('다시 조회');
    expect(html).not.toContain('제작 결과 수량');
  });
});
