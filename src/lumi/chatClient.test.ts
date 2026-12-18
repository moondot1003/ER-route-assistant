import { describe, expect, it } from 'vitest';
import { localSnapshot } from '../data/localSnapshot';
import { startLumiDraft } from '../domain/lumiBuild';
import { emptySelectionState } from '../domain/selectionState';
import { sendLumiMessage } from './chatClient';

describe('LUMI chat client', () => {
  it('executes the selected read-only tools and sends their compact results back for the final answer', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fakeFetch = async (_url: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify(bodies.length === 1 ? {
        requestId: 'turn-1', calls: [
          { name: 'get_build_stats', args: {}, reason: '현재 능력치를 확인합니다.' },
          { name: 'get_crafting_materials', args: {}, reason: '필요 재료를 계산합니다.' },
        ],
      } : { answer: '능력치와 재료를 확인했습니다.' }), { status: 200 });
    };
    const draft = startLumiDraft(emptySelectionState());
    const answer = await sendLumiMessage('빌드를 분석해 줘', [], localSnapshot, draft,
      fakeFetch as typeof fetch);
    expect(answer).toBe('능력치와 재료를 확인했습니다.');
    expect(bodies[0]).toMatchObject({ message: '빌드를 분석해 줘', history: [] });
    expect(JSON.stringify(bodies[0])).not.toContain('recipes');
    expect(bodies[1]).toMatchObject({ requestId: 'turn-1', results: [
      { name: 'get_build_stats', result: { stats: expect.any(Object) } },
      { name: 'get_crafting_materials', result: { materials: [] } },
    ] });
  });

  it('shows a concise missing-key error without exposing server details', async () => {
    const fakeFetch = async () => new Response(JSON.stringify({ error: 'gemini-key-missing' }), { status: 503 });
    await expect(sendLumiMessage('질문', [], localSnapshot, startLumiDraft(emptySelectionState()),
      fakeFetch as typeof fetch)).rejects.toThrow('Gemini API 키가 서버에 설정되지 않았습니다.');
  });

  it('passes prior user conditions to a later turn without repeating the greeting', async () => {
    let posted: Record<string, unknown> | null = null;
    const fakeFetch = async (_url: RequestInfo | URL, init?: RequestInit) => {
      posted = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({ answer: '머리 후보를 확인했어요.' }), { status: 200 });
    };
    await sendLumiMessage('머리 장비를 추천해줘', [
      { role: 'user', text: '석궁 나딘 빌드에서 영웅 장비 기준 공격 속도를 올리고 싶어' },
      { role: 'model', text: '어느 부위를 볼까요?' },
    ], localSnapshot, startLumiDraft(emptySelectionState()), fakeFetch as typeof fetch);
    expect(posted).toMatchObject({ message: '머리 장비를 추천해줘', history: [
      { role: 'user', text: expect.stringContaining('영웅 장비 기준 공격 속도') },
      { role: 'model', text: '어느 부위를 볼까요?' },
    ] });
    expect(JSON.stringify(posted)).not.toContain('안녕하세요 연구원님');
  });
});
