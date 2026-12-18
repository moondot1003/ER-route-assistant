import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LumiFormattedMessage, shouldSubmitChatOnEnter } from './chatPresentation';

describe('LUMI chat presentation', () => {
  it('sends on Enter, keeps Shift+Enter for a newline, and ignores IME confirmation', () => {
    expect(shouldSubmitChatOnEnter({ key: 'Enter', shiftKey: false, isComposing: false })).toBe(true);
    expect(shouldSubmitChatOnEnter({ key: 'Enter', shiftKey: true, isComposing: false })).toBe(false);
    expect(shouldSubmitChatOnEnter({ key: 'Enter', shiftKey: false, isComposing: true })).toBe(false);
    expect(shouldSubmitChatOnEnter({ key: 'Enter', shiftKey: false, isComposing: false, keyCode: 229 })).toBe(false);
  });

  it('renders emphasis, paragraphs and lists as escaped React nodes', () => {
    const html = renderToStaticMarkup(createElement(LumiFormattedMessage, {
      text: '**공속 +10%**를 확인했어요.\n방어력은 줄어요.\n\n### 머리 장비\n- **여우 가면**: 비교 완료\n- 카우보이 모자\n\n<script>alert(1)</script>',
    }));
    expect(html).toContain('<strong>공속 +10%</strong>');
    expect(html).toContain('방어력은 줄어요.');
    expect(html).toContain('<ul>');
    expect(html).toContain('class="lumi-chat-subheading">머리 장비');
    expect(html).toContain('<strong>여우 가면</strong>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
