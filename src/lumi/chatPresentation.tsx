import type { ReactNode } from 'react';

export interface ChatEnterKey {
  key: string;
  shiftKey: boolean;
  isComposing: boolean;
  keyCode?: number;
}

export const shouldSubmitChatOnEnter = (event: ChatEnterKey): boolean =>
  event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229;

function inline(text: string, prefix = 'inline'): ReactNode[] {
  return text.split(/(\*\*[^*\n]+\*\*)/gu).map((part, index) =>
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={`${prefix}-${index}`}>{part.slice(2, -2)}</strong> : part);
}

function lines(text: string): ReactNode[] {
  return text.split('\n').flatMap((line, index) => index === 0 ? inline(line, `line-${index}`)
    : [<br key={`break-${index}`} />, ...inline(line, `line-${index}`)]);
}

const bullet = /^\s*[-*]\s+(.+)$/u;
const numbered = /^\s*\d+[.)]\s+(.+)$/u;
const heading = /^\s{0,3}#{1,3}\s+(.+)$/u;

/** React escapes text nodes; this small formatter intentionally accepts no HTML. */
export function LumiFormattedMessage({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  const flushParagraph = () => {
    if (paragraph.length) blocks.push(<p key={blocks.length}>{lines(paragraph.join('\n'))}</p>);
    paragraph = [];
  };
  const flushList = () => {
    if (list.length) {
      const items = list.map((item, index) => <li key={index}>{inline(item)}</li>);
      blocks.push(listType === 'ol' ? <ol key={blocks.length}>{items}</ol> : <ul key={blocks.length}>{items}</ul>);
    }
    list = [];
    listType = null;
  };
  for (const line of text.split(/\r?\n/u)) {
    if (!line.trim()) { flushParagraph(); flushList(); continue; }
    const title = heading.exec(line);
    if (title) {
      flushParagraph();
      flushList();
      blocks.push(<p className="lumi-chat-subheading" key={blocks.length}>{inline(title[1])}</p>);
      continue;
    }
    const match = bullet.exec(line) ?? numbered.exec(line);
    if (match) {
      flushParagraph();
      const type = bullet.test(line) ? 'ul' : 'ol';
      if (listType && listType !== type) flushList();
      listType = type;
      list.push(match[1]);
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return <div className="lumi-chat-content">{blocks}</div>;
}
