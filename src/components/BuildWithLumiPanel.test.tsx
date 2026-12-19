import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { localSnapshot } from '../data/localSnapshot';
import { emptyEpicEquipmentSelection } from '../domain/equipmentSelection';
import { emptySelectionState } from '../domain/selectionState';
import { BuildWithLumiPanel, LumiStatTable } from './BuildWithLumiPanel';
import { lumiStatColumns, type LumiStatDisplay } from '../domain/lumiStatSummary';

describe('Build with LUMI summary', () => {
  it('reads the same character, weapon type, and five equipment selections', () => {
    const equipment = emptyEpicEquipmentSelection();
    for (const slot of ['weapon', 'chest', 'head', 'arm', 'leg'] as const) {
      equipment[slot] = localSnapshot.equipment.find((item) => item.slot === slot)?.id ?? null;
    }
    const character = localSnapshot.characters[0];
    const weaponType = localSnapshot.weaponTypes[0];
    const selection = { ...emptySelectionState(), characterId: character.id, weaponTypeId: weaponType.id, equipment };
    const html = renderToStaticMarkup(createElement(BuildWithLumiPanel, {
      data: localSnapshot, initialSelection: selection, routeMakerSelection: selection,
    }));
    expect(html).toContain(character.name);
    expect(html).toContain(weaponType.ko);
    for (const itemId of Object.values(equipment)) {
      expect(html).toContain(localSnapshot.equipment.find((item) => item.id === itemId)!.name);
    }
    expect(html).not.toContain('채팅');
  });

  it('shows readable empty selections before a build is chosen', () => {
    const selection = emptySelectionState();
    const html = renderToStaticMarkup(createElement(BuildWithLumiPanel, {
      data: localSnapshot, initialSelection: selection, routeMakerSelection: selection,
    }));
    expect(html).toContain('현재 빌드와 능력치');
    expect(html).toContain('선택 안 함');
    expect(html).toContain('계산 확인 필요');
    expect(html).toContain('Route Maker 빌드 가져오기');
    expect(html).toContain('기준 빌드 능력치');
    expect(html).toContain('시험 빌드 능력치');
    expect((html.match(/0\.5초당/g) ?? [])).toHaveLength(2);
    expect(html).toContain('Route Maker 세트');
    expect((html.match(/class="lumi-late-control"/g) ?? [])).toHaveLength(5);
    expect((html.match(/안녕하세요, 연구원님!/g) ?? [])).toHaveLength(1);
    for (const example of ['현재 빌드 능력치를 알려줘', '머리 장비를 추천하고 현재 장비와 비교해줘',
      'LUMI 시험 빌드의 머리를 여우 가면으로 바꿔줘', '실험체 레벨을 10으로 해줘',
      '지금 장비의 제작 재료와 추천 경로를 알려줘']) expect(html).toContain(example);
    expect(html).toContain('대화에서 승인할 때만');
    expect(html).toContain('루미에게 질문');
    expect(html).not.toContain('도구 사용:');
    expect(html).not.toContain('도구 실행 기록');
  });

  it('renders separate gain and loss colors in penetration comparison', () => {
    const rows: LumiStatDisplay[] = lumiStatColumns.flatMap((column) => column.map((key) => ({
      key, label: key, tokens: key === 'penetrationDefense' ? [
        { text: '0', delta: '−5', direction: 'down' as const }, { text: ' | ' },
        { text: '8%', delta: '+8%p', direction: 'up' as const },
      ] : [{ text: '0' }],
    })));
    const html = renderToStaticMarkup(createElement(LumiStatTable, { rows, label: '시험 능력치' }));
    expect(html).toContain('lumi-stat-delta--down"> −5');
    expect(html).toContain('lumi-stat-delta--up"> +8%p');
  });
  it('shows mastery skill amplification as a separate percent from flat skill amp', () => {
    const character = { ...localSnapshot.characters[0], supportedWeaponTypes: ['bow' as const],
      baseStats: { skillAmp: 0, attackSpeed: 0.13, moveSpeed: 3.5 },
      levelGrowthStats: { skillAmp: 0, moveSpeed: 0 },
      weaponMasteryBonuses: [{ weaponTypeId: 'bow' as const, uniformSections: true,
        perLevel: { attackSpeedRatio: 0.04, skillAmpRatio: 0.046 } }] };
    const data = { ...localSnapshot, metadata: { ...localSnapshot.metadata, source: 'official-api' as const },
      characters: [character] };
    const selection = { ...emptySelectionState(), characterId: character.id, weaponTypeId: 'bow' as const };
    const html = renderToStaticMarkup(createElement(BuildWithLumiPanel, {
      data, initialSelection: selection, routeMakerSelection: selection,
    }));
    expect(html).toContain('공격 속도 증가율</span><strong>4%');
    expect(html).toContain('스킬 증폭률</span><strong>4.6%');
    expect(html).toContain('숙련도 스킬 증폭률은 고정 스킬 증폭과 별도');
  });
});
