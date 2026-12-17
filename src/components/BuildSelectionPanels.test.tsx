import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptySelectionState } from '../domain/selectionState';
import type { Equipment, Trait } from '../domain/models';
import { TacticalSkillSelector } from './TacticalSkillSelector';
import { TraitSelectionPanel } from './TraitSelectionPanel';
import { LateEquipmentPanel } from './LateEquipmentPanel';

const traits: Trait[] = [
  { id: 1, name: '핵심 특성', group: 'Havoc', type: 'Core' },
  { id: 2, name: '첫 보조', group: 'Havoc', type: 'Sub1' },
  { id: 3, name: '둘째 보조', group: 'Chaos', type: 'Sub2' },
  { id: 4, name: '파괴 우', group: 'Havoc', type: 'Sub2' },
  { id: 5, name: '지원 좌', group: 'Support', type: 'Sub1' },
  { id: 6, name: '지원 우', group: 'Support', type: 'Sub2' },
  { id: 7, name: '추가 핵심', group: 'Havoc', type: 'Core' },
  { id: 8, name: '추가 지원 좌', group: 'Support', type: 'Sub1' },
];
const equipment: Equipment[] = [
  { id: 'weapon', name: '전설 글러브', rarity: 'legendary', slot: 'weapon', weaponTypeId: 'glove' },
  { id: 'bow', name: '전설 활', rarity: 'legendary', slot: 'weapon', weaponTypeId: 'bow' },
  { id: 'chest', name: '초월 옷', rarity: 'mythic', slot: 'chest' },
  { id: 'head', name: '전설 머리', rarity: 'legendary', slot: 'head' },
  { id: 'head-epic', name: '영웅 머리', rarity: 'epic', slot: 'head' },
];

describe('manual build panels', () => {
  it('shows named tactical options, one selected value and an empty fallback', () => {
    const html = renderToStaticMarkup(createElement(TacticalSkillSelector, {
      skills: [{ id: 30, name: '실험 전술' }], value: 30, onChange: () => {},
    }));
    expect(html).toContain('전술 스킬');
    expect(html).toContain('실험 전술');
    expect(html).toContain('선택 안 함');
    expect(html).not.toContain('icon-glyph');
    const empty = renderToStaticMarkup(createElement(TacticalSkillSelector, { skills: [], value: null, onChange: () => {} }));
    expect(empty).toContain('disabled');
  });

  it('separates primary and secondary trait slots by verified type and tolerates missing data', () => {
    const html = renderToStaticMarkup(createElement(TraitSelectionPanel, {
      traits, value: { ...emptySelectionState().traits, primaryGroup: 'Havoc', core: 1,
        primarySub1: 2, primarySub2: 4, secondaryGroup: 'Support', secondarySub1: 5, secondarySub2: 6 },
      onGroupChange: () => {}, onChange: () => {},
    }));
    expect(html).toContain('주특성');
    expect(html).toContain('부특성');
    expect(html.match(/<select/g)).toHaveLength(2);
    expect(html.match(/class="equipment-dropdown trait-dropdown"/g)).toHaveLength(5);
    expect(html).toContain('핵심 특성');
    expect(html).toContain('첫 보조');
    expect(html).not.toContain('둘째 보조');
    expect(html).toContain('지원 좌');
    expect(html).toContain('지원 우');
    expect(html).toContain('trait-group--Havoc');
    expect(html).toContain('trait-group--Support');
    expect(html).toMatch(/<h3 class="trait-group--Havoc">주특성<\/h3>/);
    expect(html).toMatch(/<h3 class="trait-group--Support">부특성<\/h3>/);
    for (const [label, name, group] of [
      ['주특성 핵심', '핵심 특성', 'Havoc'], ['주특성 좌특성', '첫 보조', 'Havoc'],
      ['주특성 우특성', '파괴 우', 'Havoc'], ['부특성 좌특성', '지원 좌', 'Support'],
      ['부특성 우특성', '지원 우', 'Support'],
    ]) {
      expect(html).toContain(`aria-label="${label}: ${name}"`);
      expect(html).toContain(`class="dropdown-trigger trait-group--${group}"`);
      expect(html).toContain(`class="dropdown-option trait-group--${group}">${name}</button>`);
    }
    expect(html).toContain('class="dropdown-option trait-group--Havoc">추가 핵심</button>');
    expect(html).toContain('class="dropdown-option trait-group--Support">추가 지원 좌</button>');
    expect(html).toContain('role="listbox" aria-label="주특성 핵심 목록"');
    const groupChoices = [...html.matchAll(/<select[^>]*>([\s\S]*?)<\/select>/g)];
    expect(groupChoices[0][1]).not.toContain('value="Support"');
    expect(groupChoices[1][1]).not.toContain('value="Havoc"');
    const duplicate = renderToStaticMarkup(createElement(TraitSelectionPanel, {
      traits, value: { ...emptySelectionState().traits, primaryGroup: 'Havoc', secondaryGroup: 'Havoc' },
      onGroupChange: () => {}, onChange: () => {},
    }));
    expect(duplicate).toContain('<h3>부특성</h3>');
    const empty = renderToStaticMarkup(createElement(TraitSelectionPanel, {
      traits: [], value: emptySelectionState().traits, onGroupChange: () => {}, onChange: () => {},
    }));
    expect(empty.match(/disabled=""/g)).toHaveLength(2);
    expect(empty.match(/aria-disabled="true"/g)).toHaveLength(5);
    expect(empty).not.toContain('trait-group--Havoc');
  });

  it('shows five named late slots per row and disables the correct boundary buttons', () => {
    const sets = emptySelectionState().lateEquipment;
    const props = { equipment, sets, characterId: 'current', weaponTypeId: 'glove' as const,
      onAdd: () => {}, onRemove: () => {}, onChange: () => {} };
    const one = renderToStaticMarkup(createElement(LateEquipmentPanel, props));
    expect(one).toContain('후반 장비 교체 계획');
    expect(one.match(/class="equipment-dropdown"/g)).toHaveLength(5);
    expect(one).toContain('전설 글러브');
    expect(one).not.toContain('전설 활');
    expect(one).toContain('초월 옷');
    expect(one).toMatch(/dropdown-option rarity-legendary[^>]*><span>전설 글러브/);
    expect(one).toMatch(/dropdown-option rarity-mythic[^>]*><span>초월 옷/);
    expect(one).toMatch(/dropdown-option rarity-legendary[^>]*><span>전설 머리/);
    expect(one).not.toContain('영웅 머리');
    expect(one.indexOf('전설 장비')).toBeLessThan(one.indexOf('초월 장비'));
    expect(one).toContain('aria-label="마지막 후반 장비 세트 제거"');
    const selected = renderToStaticMarkup(createElement(LateEquipmentPanel, {
      ...props, sets: [{ ...sets[0], weapon: 'weapon', chest: 'chest', head: 'head' }],
    }));
    expect(selected).toMatch(/dropdown-trigger rarity-legendary[^>]*><span>전설 글러브/);
    expect(selected).toMatch(/dropdown-trigger rarity-mythic[^>]*><span>초월 옷/);
    expect(selected).toMatch(/dropdown-trigger rarity-legendary[^>]*><span>전설 머리/);
    const five = renderToStaticMarkup(createElement(LateEquipmentPanel, { ...props, sets: Array(5).fill(sets[0]) }));
    expect(five.match(/class="late-equipment-set"/g)).toHaveLength(5);
    expect(five).toMatch(/<button[^>]*disabled=""[^>]*aria-label="후반 장비 세트 추가"/);
  });
});
