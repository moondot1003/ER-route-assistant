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
        assert.match(instruction, /이어 쓰고 다시 묻지 마세요/);
        assert.match(instruction, /영웅 장비 기준/);
        assert.match(instruction, /영웅 장비를 추천해줘/);
        assert.match(instruction, /후반 장비를 추천해줘/);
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

  it('accepts one all-slot search without a candidate grade and returns its counts to the model', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const agent = createLumiAgent({ keyProvider: () => 'fixture-key', modelCall: async (contents) => {
        const last = contents.at(-1);
        if (last.parts[0].functionResponse) {
          const result = last.parts[0].functionResponse;
          assert.equal(result.name, 'find_equipment_candidates');
          assert.equal(result.response.compatibleCandidatesChecked, 12);
          assert.equal(result.response.returnedCount, 3);
          return { role: 'model', parts: [{ text: '다섯 부위에서 확인한 세 후보와 손실을 알려드릴게요.' }] };
        }
        return call('find_equipment_candidates', { basis: 'epic', goal: 'attackSpeed' });
      } });
      const first = await agent.start({ message: '네가 추천해줄래?', context: '나딘 석궁 빌드',
        history: [{ role: 'user', text: '영웅 장비 기준 공격 속도를 높이고 싶어' }] });
      assert.deepEqual(first.calls[0].args, { basis: 'epic', goal: 'attackSpeed' });
      const final = await agent.continue({ requestId: first.requestId, results: [{ name: 'find_equipment_candidates',
        result: { compatibleCandidatesChecked: 12, returnedCount: 3 } }] });
      assert.match(final.answer, /세 후보와 손실/);
      assert.deepEqual(info.mock.calls.map((entry) => entry[1]), [
        { stage: 'selected', sequence: 1, tool: 'find_equipment_candidates' },
        { stage: 'result', sequence: 1, tool: 'find_equipment_candidates', success: true },
      ]);
    } finally { info.mockRestore(); }
  });

  it('creates a proposal only for an official item ID that appeared in the observed tool result', async () => {
    const context = JSON.stringify({ characterId: 'official:character:6', weaponTypeId: 'crossbow' });
    const modelCall = async (contents) => contents.at(-1).parts[0].functionResponse
      ? call('present_equipment_proposal', { itemId: 'official:item:201421', buildTarget: 'lumi' })
      : call('find_equipment_candidates', { slot: 'head', rarity: 'epic', basis: 'epic', goal: 'attackSpeed' });
    const agent = createLumiAgent({ keyProvider: () => 'fixture-key', modelCall });
    const first = await agent.start({ message: '영웅 머리 장비를 추천해줘', context, history: [] });
    assert.deepEqual(first.calls[0].args, { slot: 'head', rarity: 'epic', basis: 'epic', goal: 'attackSpeed' });
    const toolResult = { source: 'official-api', basis: 'epic', goal: 'attackSpeed',
      searchedSlots: ['머리'], searchedRarities: ['영웅'],
      compatibleCandidatesChecked: 12, returnedCount: 1,
      candidates: [{ itemId: 'official:item:201421', name: '여우 가면', slot: 'head', rarity: 'epic',
        currentItemId: 'official:item:201400', currentName: '기존 머리', before: '1.16', after: '1.38',
        additionalAttackSpeed: { before: '20%', after: '30%' },
        losses: ['공격력: 120 −8', '치명타 확률: 20% −5%p'] }] };
    const final = await agent.continue({ requestId: first.requestId,
      results: [{ name: 'find_equipment_candidates', result: toolResult }] });
    assert.match(final.answer, /영웅 단계 교체안/);
    assert.match(final.answer, /기존 머리 대신 여우 가면/);
    assert.doesNotMatch(final.answer, /12개 호환 후보|전달받았어요|official:item/);
    assert.match(final.answer, /1\.16 → 1\.38/);
    assert.match(final.answer, /추가 공속 20% → 30%, 최종 공속 1\.16 → 1\.38/);
    assert.match(final.answer, /LUMI 시험 빌드/);
    assert.match(final.answer, /이렇게 바꿀까요/);
    assert.doesNotMatch(final.answer, /버튼/);
    assert.match(final.answer, /공격력/);
    assert.deepEqual(final.proposal, {
      itemId: 'official:item:201421', name: '여우 가면', slot: 'head', rarity: 'epic',
      basis: 'epic', goal: 'attackSpeed', before: '1.16', after: '1.38',
      additionalAttackSpeed: { before: '20%', after: '30%' },
      currentItemId: 'official:item:201400', currentName: '기존 머리',
      losses: ['공격력: 120 −8', '치명타 확률: 20% −5%p'], checkedCount: 12, returnedCount: 1,
      characterId: 'official:character:6', weaponTypeId: 'crossbow', buildTarget: 'lumi',
      slotName: '머리', rarityName: '영웅', goalName: '공격 속도', target: 'epic',
    });
    const bad = createLumiAgent({ keyProvider: () => 'fixture-key', modelCall: async (contents) =>
      contents.at(-1).parts[0].functionResponse
        ? call('present_equipment_proposal', { itemId: 'official:item:999999', buildTarget: 'lumi' })
        : call('find_equipment_candidates', { slot: 'head', rarity: 'epic', basis: 'epic', goal: 'attackSpeed' }) });
    const pending = await bad.start({ message: '영웅 머리 장비를 추천해줘', context, history: [] });
    await assert.rejects(bad.continue({ requestId: pending.requestId,
      results: [{ name: 'find_equipment_candidates', result: toolResult }] }),
    (error) => error instanceof LumiError && error.kind === 'invalid-equipment-proposal');
  });

  it('describes legendary gear as a later upgrade rather than an epic-stage replacement', async () => {
    const context = JSON.stringify({ characterId: 'official:character:6', weaponTypeId: 'crossbow' });
    const agent = createLumiAgent({ keyProvider: () => 'fixture-key', modelCall: async (contents) =>
      contents.at(-1).parts[0].functionResponse
        ? call('present_equipment_proposal', { itemId: 'official:item:204407', buildTarget: 'lumi' })
        : call('find_equipment_candidates', { slot: 'leg', rarity: 'legendary', basis: 'epic', goal: 'attackSpeed' }) });
    const first = await agent.start({ message: '후반 다리 장비를 추천해줘', context, history: [] });
    assert.equal(first.calls[0].args.rarity, 'legendary');
    const final = await agent.continue({ requestId: first.requestId,
      results: [{ name: 'find_equipment_candidates', result: {
        source: 'official-api', basis: 'epic', goal: 'attackSpeed', searchedSlots: ['다리'],
        searchedRarities: ['전설'], compatibleCandidatesChecked: 3, returnedCount: 1,
        candidates: [{ itemId: 'official:item:204407', name: '미스릴 부츠', slot: 'leg', rarity: 'legendary',
          currentItemId: 'official:item:204401', currentName: '기존 다리', before: '1.16', after: '1.42', losses: [] }],
      } }] });
    assert.match(final.answer, /전설·초월 후반 업그레이드안/);
    assert.match(final.answer, /후반 장비 세트 1에 이렇게 바꿀까요/);
    assert.doesNotMatch(final.answer, /호환 후보를 검사|버튼/);
    assert.equal(final.proposal.target, 'late');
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

  it('permits trial mutation calls only for direct edit requests', async () => {
    const agent = createLumiAgent({ keyProvider: () => 'fixture-key', modelCall: async (contents) =>
      contents.at(-1).parts[0].functionResponse
        ? { role: 'model', parts: [{ text: '변경 결과를 확인했어요.' }] }
        : call('set_lumi_level', { kind: 'character', level: 10 }) });
    await assert.rejects(agent.start({ message: '레벨 10으로 바꾸면 어떨까?', context: '빌드', history: [] }),
      (error) => error instanceof LumiError && error.kind === 'mutation-not-authorized');
    await assert.rejects(agent.start({ message: '추천해줘', context: '빌드', history: [] }),
      (error) => error instanceof LumiError && error.kind === 'mutation-not-authorized');
    await assert.rejects(agent.start({ message: '실험체 레벨 12로 해줘', context: '빌드', history: [] }),
      (error) => error instanceof LumiError && error.kind === 'mutation-not-authorized');
    await assert.rejects(agent.start({ message: '실험체 레벨 10으로 해줘, 후반 장비 세트 2에서',
      context: JSON.stringify({ lateTrialSetNumber: 1 }), history: [] }),
    (error) => error instanceof LumiError && error.kind === 'mutation-not-authorized');
    const step = await agent.start({ message: '실험체 레벨 10으로 해줘', context: '빌드', history: [] });
    assert.equal(step.calls[0].name, 'set_lumi_level');
    const done = await agent.continue({ requestId: step.requestId,
      results: [{ name: 'set_lumi_level', result: { success: true, level: 10 } }] });
    assert.match(done.answer, /확인했어요/);
    const failed = await agent.start({ message: '실험체 레벨 10으로 해줘', context: '빌드', history: [] });
    const failure = await agent.continue({ requestId: failed.requestId,
      results: [{ name: 'set_lumi_level', result: { success: false, reason: '레벨을 확인해 주세요.' } }] });
    assert.equal(failure.answer, '레벨을 확인해 주세요.');
    await assert.rejects(agent.continue({ requestId: failed.requestId,
      results: [{ name: 'set_lumi_level', result: { success: true } }] }),
    (error) => error instanceof LumiError && error.kind === 'invalid-tool-results');
  });

  it('uses the verified strict-threshold count instead of a model-invented count', async () => {
    const agent = createLumiAgent({ keyProvider: () => 'fixture-key', modelCall: async (contents) =>
      contents.at(-1).parts[0].functionResponse
        ? { role: 'model', parts: [{ text: '공속 1.4 초과 후보가 5개예요. 1.37도 포함돼요.' }] }
        : call('find_equipment_candidates', { basis: 'epic', goal: 'attackSpeed',
          minimum: 1.4, minimumComparison: 'gt' }) });
    const first = await agent.start({ message: '공속 1.4 초과 후보를 알려줘', context: '빌드', history: [] });
    const final = await agent.continue({ requestId: first.requestId, results: [{ name: 'find_equipment_candidates',
      result: { source: 'official-api', basis: 'epic', goal: 'attackSpeed',
        searchedSlots: ['무기', '옷', '머리', '팔/장식', '다리'], searchedRarities: ['영웅', '전설', '초월'],
        compatibleCandidatesChecked: 12, returnedCount: 1,
        condition: { operator: '>', value: 1.4, matchedCount: 1 },
        candidates: [{ itemId: 'official:item:201421', name: '조건 충족 장비', slot: 'head',
          rarity: 'epic', currentItemId: 'official:item:201400', before: '1.2', after: '1.41', losses: [] }],
      } }] });
    assert.match(final.answer, /조건을 충족한 후보는 1개/);
    assert.doesNotMatch(final.answer, /1\.37|5개/);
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
      assert.deepEqual(warn.mock.calls.map((entry) => ({ ...entry[1], requestBytes: undefined })), [
        { stage: 'after-tool', http: 400, kind: 'gemini-invalid-request', requestBytes: undefined },
        { stage: 'after-tool', http: 404, kind: 'gemini-model-unavailable', requestBytes: undefined },
        { stage: 'after-tool', http: 429, kind: 'gemini-rate-limited', requestBytes: undefined },
        { stage: 'after-tool', http: 503, kind: 'gemini-service-unavailable', requestBytes: undefined },
      ]);
      assert.equal(warn.mock.calls.every((entry) => Number.isInteger(entry[1].requestBytes) &&
        entry[1].requestBytes > 0), true);
      assert.equal(JSON.stringify(warn.mock.calls).includes('fixture-key'), false);
      assert.equal(JSON.stringify(warn.mock.calls).includes('private-question'), false);
    } finally { fetchMock.mockRestore(); warn.mockRestore(); }
  });
});
