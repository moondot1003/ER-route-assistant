import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { nextWorkspaceTab, WorkspaceTabs } from './WorkspaceTabs';

describe('workspace tabs', () => {
  it('defaults to a focusable Route Maker tab and identifies both panels', () => {
    const html = renderToStaticMarkup(createElement(WorkspaceTabs, {
      activeTab: 'route-maker', onChange: () => {},
    }));
    expect(html).toContain('Eternal Return - 아글라이아 연구수첩');
    expect(html.indexOf('Eternal Return - 아글라이아 연구수첩')).toBeLessThan(html.indexOf('Route Maker'));
    expect(html).toContain('role="tablist"');
    expect(html).toMatch(/id="route-maker-tab"[^>]*aria-selected="true"[^>]*aria-controls="route-maker-panel"[^>]*tabindex="0"/);
    expect(html).toMatch(/id="lumi-tab"[^>]*aria-selected="false"[^>]*aria-controls="lumi-panel"[^>]*tabindex="-1"/);
    expect(html).toContain('Route Maker');
    expect(html).toContain('Build with LUMI');
    const switched = renderToStaticMarkup(createElement(WorkspaceTabs, {
      activeTab: 'lumi', onChange: () => {},
    }));
    expect(switched).toMatch(/id="lumi-tab"[^>]*aria-selected="true"[^>]*tabindex="0"/);
  });

  it('supports arrow, Home, and End keyboard navigation', () => {
    expect(nextWorkspaceTab('route-maker', 'ArrowRight')).toBe('lumi');
    expect(nextWorkspaceTab('lumi', 'ArrowLeft')).toBe('route-maker');
    expect(nextWorkspaceTab('lumi', 'Home')).toBe('route-maker');
    expect(nextWorkspaceTab('route-maker', 'End')).toBe('lumi');
    expect(nextWorkspaceTab('route-maker', 'Tab')).toBeNull();
  });
});
