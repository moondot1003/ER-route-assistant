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
    expect(answer).toEqual({ answer: '능력치와 재료를 확인했습니다.' });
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

  it('returns a structured proposal from the server without parsing the answer text', async () => {
    const proposal = { itemId: 'official:item:201421', slot: 'head', name: '여우 가면' };
    const fakeFetch = async () => new Response(JSON.stringify({
      answer: '머리 장비를 제안해요.', proposal,
    }), { status: 200 });
    const result = await sendLumiMessage('추천해줘', [], localSnapshot,
      startLumiDraft(emptySelectionState()), fakeFetch as typeof fetch);
    expect(result).toEqual({ answer: '머리 장비를 제안해요.', proposal });
  });

  it('commits a direct LUMI level edit only after the tool result is observed and the turn finishes', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fakeFetch = async (_url: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify(bodies.length === 1 ? {
        requestId: 'edit-1', calls: [{ name: 'set_lumi_level', args: { kind: 'character', level: 10 } }],
      } : { answer: 'LUMI 시험 빌드의 실험체 레벨을 10으로 바꿨어요.' }), { status: 200 });
    };
    const draft = startLumiDraft(emptySelectionState());
    const result = await sendLumiMessage('실험체 레벨 10으로 해줘', [], localSnapshot, draft,
      fakeFetch as typeof fetch);
    expect(result.draft?.characterLevel).toBe(10);
    expect(draft.characterLevel).toBe(1);
    expect(bodies[1]).toMatchObject({ results: [{ name: 'set_lumi_level', result: {
      success: true, build: 'LUMI 시험 빌드', level: 10, stats: expect.any(Object),
    } }] });
  });

  it('does not commit a provisional edit when a later mutation in the same turn fails', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fakeFetch = async (_url: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify(bodies.length === 1 ? {
        requestId: 'edit-2', calls: [
          { name: 'set_lumi_level', args: { kind: 'character', level: 10 } },
          { name: 'set_lumi_equipment', args: { slot: 'head', itemName: '없는 장비' } },
        ],
      } : { answer: '호환 장비를 찾지 못해 변경하지 않았어요.' }), { status: 200 });
    };
    const draft = startLumiDraft(emptySelectionState());
    const answer = await sendLumiMessage('변경해줘', [], localSnapshot, draft, fakeFetch as typeof fetch);
    expect(answer.draft).toBeUndefined();
    expect(draft.characterLevel).toBe(1);
    expect(bodies[1]).toMatchObject({ results: [
      { name: 'set_lumi_level', result: { success: true } },
      { name: 'set_lumi_equipment', result: { success: false } },
    ] });
  });
});
