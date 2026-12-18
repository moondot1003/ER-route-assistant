import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it, vi } from 'vitest';
import { callGemini, createLumiAgent, LumiError } from './lumiAgent.mjs';

const call = (name, args = {}) => ({ role: 'model', parts: [{ functionCall: { name, args,
  id: 'tool-1' }, thoughtSignature: 'opaque-signature' }] });

describe('LUMI model tool loop', () => {
  it('loads the dedicated Markdown instructions into every Gemini request', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify({ candidates: [{ content: { role: 'model',
        parts: [{ text: '확인했어요.' }] } }] }), { status: 200 }));
    try {
      await callGemini([{ role: 'user', parts: [{ text: '질문' }] }], 'fixture-key', 'initial');
      await callGemini([{ role: 'user', parts: [{ text: '질문' }] }], 'fixture-key', 'after-tool');
      const instruction = await readFile(new URL('./LUMI_INSTRUCTIONS.md', import.meta.url), 'utf8');
      for (const [, init] of fetchMock.mock.calls) {
        const body = JSON.parse(init.body);
        assert.equal(body.systemInstruction.parts[0].text, instruction);
        assert.match(instruction, /임의로 정하지 말고/);
        assert.match(instruction, /영웅 장비 기준/);
      }
    } finally { fetchMock.mockRestore(); }
  });

  it('lets different questions choose different tools and returns each result to the model', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const observed = [];
    const agent = createLumiAgent({ keyProvider: () => 'fixture-key', modelCall: async (contents) => {
      const last = contents.at(-1);
      if (last.parts[0].functionResponse) {
        assert.equal(last.role, 'user');
        assert.equal(last.parts[0].functionResponse.id, 'tool-1');
        assert.equal(contents.at(-2).parts[0].thoughtSignature, 'opaque-signature');
        const result = last.parts[0].functionResponse;
        observed.push(result);
        return { role: 'model', parts: [{ text: `${result.name}: ${result.response.value}` }] };
      }
      return contents.at(-1).parts[0].text.includes('능력치')
        ? call('get_build_stats') : call('get_crafting_materials');
    } });
    const stats = await agent.start({ message: '현재 능력치?', context: '시험 빌드', history: [] });
    assert.equal(stats.calls[0].name, 'get_build_stats');
    assert.equal(stats.calls[0].id, 'tool-1');
    assert.match(stats.calls[0].reason, /능력치/);
    const statsAnswer = await agent.continue({ requestId: stats.requestId,
      results: [{ name: 'get_build_stats', result: { value: '공격력 100' } }] });
    assert.equal(statsAnswer.answer, 'get_build_stats: 공격력 100');
    const materials = await agent.start({ message: '필요 재료?', context: '시험 빌드', history: [] });
    assert.equal(materials.calls[0].name, 'get_crafting_materials');
    const materialsAnswer = await agent.continue({ requestId: materials.requestId,
      results: [{ name: 'get_crafting_materials', result: { value: '나뭇가지 2개' } }] });
    assert.equal(materialsAnswer.answer, 'get_crafting_materials: 나뭇가지 2개');
    assert.deepEqual(observed.map((entry) => entry.name), ['get_build_stats', 'get_crafting_materials']);
    assert.deepEqual(info.mock.calls.map((entry) => entry[1]), [
      { stage: 'selected', sequence: 1, tool: 'get_build_stats' },
      { stage: 'result', sequence: 1, tool: 'get_build_stats', success: true },
      { stage: 'selected', sequence: 1, tool: 'get_crafting_materials' },
      { stage: 'result', sequence: 1, tool: 'get_crafting_materials', success: true },
    ]);
    info.mockRestore();
  });

  it('rejects missing keys, unknown tools, malformed inputs, and excess calls', async () => {
    const missing = createLumiAgent({ keyProvider: () => undefined, modelCall: async () => call('get_build_stats') });
    await assert.rejects(missing.start({ message: '질문', context: '빌드', history: [] }),
      (error) => error instanceof LumiError && error.kind === 'gemini-key-missing');
    const bad = createLumiAgent({ keyProvider: () => 'fixture-key', modelCall: async () => call('write_build') });
    await assert.rejects(bad.start({ message: '질문', context: '빌드', history: [] }),
      (error) => error instanceof LumiError && error.kind === 'invalid-tool-call');
    const invalidArgs = createLumiAgent({ keyProvider: () => 'fixture-key', modelCall: async () =>
      call('compare_equipment', { slot: 'invalid', candidateName: '장비' }) });
    await assert.rejects(invalidArgs.start({ message: '질문', context: '빌드', history: [] }),
      (error) => error instanceof LumiError && error.kind === 'invalid-tool-arguments');
    const invalidSearch = createLumiAgent({ keyProvider: () => 'fixture-key', modelCall: async () =>
      call('find_equipment_candidates', { slot: 'head', rarity: 'epic', basis: 'epic', goal: 'made-up-stat' }) });
    await assert.rejects(invalidSearch.start({ message: '질문', context: '빌드', history: [] }),
      (error) => error instanceof LumiError && error.kind === 'invalid-tool-arguments');
    const loop = createLumiAgent({ keyProvider: () => 'fixture-key', modelCall: async () => call('get_build_stats') });
    let step = await loop.start({ message: '질문', context: '빌드', history: [] });
    for (let count = 0; count < 3; count += 1) step = await loop.continue({ requestId: step.requestId,
      results: [{ name: 'get_build_stats', result: { value: count } }] });
    await assert.rejects(loop.continue({ requestId: step.requestId,
      results: [{ name: 'get_build_stats', result: { value: 4 } }] }),
    (error) => error instanceof LumiError && error.kind === 'tool-limit-reached');
  });

  it('classifies request format, free quota, and service errors without logging request data', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    try {
      for (const [status, expected] of [[400, 'gemini-invalid-request'],
        [404, 'gemini-model-unavailable'], [429, 'gemini-rate-limited'], [503, 'gemini-service-unavailable']]) {
        fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: status,
          status: status === 400 ? 'INVALID_ARGUMENT' : status === 429 ? 'RESOURCE_EXHAUSTED' : 'UNAVAILABLE' } }),
        { status }));
        await assert.rejects(callGemini([{ role: 'user', parts: [{ text: 'private-question' }] }],
          'fixture-key', 'after-tool'), (error) => error instanceof LumiError && error.kind === expected);
      }
      assert.deepEqual(warn.mock.calls.map((entry) => entry[1]), [
        { stage: 'after-tool', http: 400, kind: 'gemini-invalid-request' },
        { stage: 'after-tool', http: 404, kind: 'gemini-model-unavailable' },
        { stage: 'after-tool', http: 429, kind: 'gemini-rate-limited' },
        { stage: 'after-tool', http: 503, kind: 'gemini-service-unavailable' },
      ]);
      assert.equal(JSON.stringify(warn.mock.calls).includes('fixture-key'), false);
      assert.equal(JSON.stringify(warn.mock.calls).includes('private-question'), false);
    } finally { fetchMock.mockRestore(); warn.mockRestore(); }
  });
});
