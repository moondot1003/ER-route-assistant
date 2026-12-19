import { describe, expect, it } from 'vitest';
import { createOfficialCatalog, type OfficialProjection } from './officialCatalog';
import { calculateBasicMaterials } from '../domain/craftingCalculator';
import { acquisitionForBasicMaterialWithData } from './craftingRequirements';
import { evaluateOrderedRoute, recommendRoutes } from '../domain/routeRecommendations';
import { calculateSelectedEquipmentMaterials, startingInventoryForWeapon } from './craftingRequirements';
import { emptyEpicEquipmentSelection, epicEquipmentOptions, selectEpicEquipment } from '../domain/equipmentSelection';
import { applyCharacterEquipmentRules, resetChangeableEquipment } from '../domain/specialEquipment';
import { findCraftableEquipment } from '../domain/craftableEquipment';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CraftableEquipmentPanel } from '../components/CraftableEquipmentPanel';
import { EquipmentSelectionPanel } from '../components/EquipmentSelectionPanel';
import { importOfficialWeaponRoute, type OfficialWeaponRoute } from './weaponRoutes';
import { calculateLumiStats } from '../domain/lumiStats';
import { summarizeLumiStats } from '../domain/lumiStatSummary';

const fixture: OfficialProjection = {
  fetchedAt: '2026-01-01T00:00:00.000Z',
  characters: [{ code: 1, name: '실험 실험체', weapons: ['OneHandSword', 'HighAngleFire'] }],
  items: [
    { code: 1, name: '셔츠', kind: 'ItemArmor', grade: 'Common', slot: 'Chest', weaponType: null, ingredients: [], hasUnresolvedIngredient: false, stats: {} },
    { code: 2, name: '운동화', kind: 'ItemArmor', grade: 'Common', slot: 'Leg', weaponType: null, ingredients: [], hasUnresolvedIngredient: false, stats: {} },
    { code: 3, name: '덧댄 가죽', kind: 'ItemMisc', grade: 'Common', slot: null, weaponType: null, ingredients: [], hasUnresolvedIngredient: false, stats: {} },
    { code: 4, name: '가죽 갑옷', kind: 'ItemArmor', grade: 'Uncommon', slot: 'Chest', weaponType: null, ingredients: [1, 3], hasUnresolvedIngredient: false, stats: { defense: 17 } },
    { code: 5, name: '실험 무기', kind: 'ItemWeapon', grade: 'Epic', slot: 'Weapon', weaponType: 'OneHandSword', ingredients: [], hasUnresolvedIngredient: false, stats: { attackPower: 20 } },
  ],
  areas: [{ code: 10, name: '항구', apiName: 'Harbor', hasHyperloop: false }],
  spawns: [{ areaCode: 10, itemCode: 3, group: 1001 }],
  tacticalSkills: [{ code: 30, name: '실험 전술', iconKey: 'VSkillIcon_4000000' }],
  traits: [{ code: 7000601, name: '실험 핵심', group: 'Havoc', type: 'Core' },
    { code: 7000602, name: null, group: 'Havoc', type: 'Sub1' }],
};

describe('official projection adapter', () => {
  it('carries a compact Aya build through official IDs into level 5 / mastery 4 calculations', () => {
    const zeros = { attackPower: 0, attackPowerByLv: 0, defense: 0, defenseByLv: 0, maxHp: 0,
      maxHpByLv: 0, hpRegen: 0, hpRegenRatio: 0, skillAmp: 0, skillAmpByLevel: 0,
      skillAmpRatio: 0, attackSpeedRatio: 0, moveSpeed: 0, moveSpeedRatio: 0,
      criticalStrikeChance: 0, cooldownReduction: 0, penetrationDefense: 0, penetrationDefenseRatio: 0 };
    const flow: OfficialProjection = { ...fixture,
      characters: [{ code: 2, name: '아야', weapons: ['AssaultRifle'],
        baseStats: { attackPower: 40, defense: 51, maxHp: 905, hpRegen: 0.75, attackSpeed: 0.11,
          moveSpeed: 3.55, skillAmp: 0 },
        levelGrowthStats: { attackPower: 4.1, defense: 2.3, maxHp: 76, hpRegen: 0.06,
          attackSpeed: 0, moveSpeed: 0, skillAmp: 0 },
        masteryBonuses: [{ weaponType: 'AssaultRifle', uniformSections: true,
          options: [{ name: 'AttackSpeedRatio', value: 0.035, uniform: true },
            { name: 'IncreaseBasicAttackDamageRatio', value: 0.015, uniform: true }] }] }],
      weaponTypeInfo: [{ weaponType: 'AssaultRifle', baseAttackSpeed: 0.55 }],
      items: [...fixture.items,
        item(117501, '아그니', 'ItemWeapon', 'Epic', 'Weapon', 'AssaultRifle', [], { ...zeros, attackPower: 71, attackSpeedRatio: 0.35 }),
        item(202405, '광학미채 슈트', 'ItemArmor', 'Epic', 'Chest', null, [], { ...zeros, attackPower: 7,
          attackPowerByLv: 3, defense: 13, criticalStrikeChance: 0.24 }),
        item(201421, '여우 가면', 'ItemArmor', 'Epic', 'Head', null, [], { ...zeros, attackPower: 10,
          attackSpeedRatio: 0.32, criticalStrikeChance: 0.28 }),
        item(203415, '미닛맨의 표식', 'ItemArmor', 'Epic', 'Arm', null, [], { ...zeros, attackPower: 24,
          attackSpeedRatio: 0.18, criticalStrikeChance: 0.24 }),
        item(204418, '글레디에이터', 'ItemArmor', 'Epic', 'Leg', null, [], { ...zeros,
          attackSpeedRatio: 0.16, criticalStrikeChance: 0.25, moveSpeed: 0.22 }),
        item(201410, '황실 부르고넷', 'ItemArmor', 'Epic', 'Head', null, [], { ...zeros,
          moveSpeedRatio: 0.02 }),
      ] };
    const data = createOfficialCatalog(flow);
    const selected = { weapon: 'official:item:117501', chest: 'official:item:202405',
      head: 'official:item:201421', arm: 'official:item:203415', leg: 'official:item:204418' };
    const lines = calculateLumiStats(data, 'official:character:2', 'assault-rifle', selected, 5, 4);
    const displayed = new Map(summarizeLumiStats(lines).map((row) => [row.key,
      row.tokens.map((part) => part.text).join('')]));
    expect(data.characters[0].weaponMasteryBonuses?.[0].perLevel).toEqual({
      attackSpeedRatio: 0.035, basicAttackAmpRatio: 0.015,
    });
    expect(lines.find((line) => line.key === 'attackSpeed')?.parts.find((part) => part.label === '무기 숙련도 증가')?.value)
      .toBeCloseTo(14);
    expect(lines.find((line) => line.key === 'basicAttackAmpRatio')?.knownSum).toBeCloseTo(6);
    for (const [level, speed, basic] of [[1, 3.5, 1.5], [4, 14, 6], [20, 70, 30]]) {
      const atLevel = calculateLumiStats(data, 'official:character:2', 'assault-rifle', selected, 5, level);
      expect(atLevel.find((line) => line.key === 'attackSpeed')?.parts.find((part) => part.label === '무기 숙련도 증가')?.value)
        .toBeCloseTo(speed);
      expect(atLevel.find((line) => line.key === 'basicAttackAmpRatio')?.knownSum).toBeCloseTo(basic);
    }
    expect(displayed.get('maxHp')).toBe('1,209');
    expect(displayed.get('hpRegen')).toBe('0.99');
    expect(displayed.get('defense')).toBe('73.2');
    expect(displayed.get('attackPower')).toBe('183.4');
    expect(displayed.get('skillAmp')).toBe('0');
    expect(displayed.get('criticalStrikeChance')).toBe('101%');
    expect(displayed.get('moveSpeed')).toBe('3.77');
    const ratioHead = { ...selected, head: 'official:item:201410' };
    const ratioStats = calculateLumiStats(data, 'official:character:2', 'assault-rifle', ratioHead, 5, 4);
    expect(ratioStats.find((line) => line.key === 'attackSpeed')?.parts.find((part) => part.label === '무기 숙련도 증가')?.value)
      .toBeCloseTo(14);
    expect(data.equipment.find((entry) => entry.id === ratioHead.head)?.numericStats?.moveSpeedRatio).toBe(0.02);
    expect(ratioStats.find((entry) => entry.key === 'moveSpeedRatio')?.knownSum).toBe(2);
    const ratioMove = summarizeLumiStats(ratioStats, lines).find((entry) => entry.key === 'moveSpeed');
    expect(ratioMove?.tokens).toEqual([{ text: '3.85', delta: '+0.08', direction: 'up' }]);
    expect(displayed.get('cooldownReduction')).toBe('0 (0%)');
    expect(displayed.get('attackSpeed')).toBe('계산 확인 필요');
  });
  it('keeps the confirmed light-boots regeneration ratio decimal through the catalog and stat display', () => {
    const projection: OfficialProjection = { ...fixture,
      characters: [{ code: 7, name: '현우', weapons: ['Glove'],
        baseStats: { hpRegen: 1.8 }, levelGrowthStats: { hpRegen: 0.09 } }],
      items: [...fixture.items,
        item(204402, '경량화 부츠', 'ItemArmor', 'Epic', 'Leg', null, [],
          { hpRegen: 0, hpRegenRatio: 0.25 })],
    };
    const data = createOfficialCatalog(projection);
    expect(data.equipment.find((entry) => entry.id === 'official:item:204402')?.numericStats)
      .toMatchObject({ hpRegen: 0, hpRegenRatio: 0.25 });
    const rows = calculateLumiStats(data, 'official:character:7', 'glove',
      { ...emptyEpicEquipmentSelection(), leg: 'official:item:204402' }, 10, 1);
    expect(rows.find((entry) => entry.key === 'hpRegen')?.knownSum).toBeCloseTo(3.2625);
    expect(summarizeLumiStats(rows).find((entry) => entry.key === 'hpRegen')?.tokens)
      .toEqual([{ text: '3.26' }]);
  });
  it('keeps Nadine bow mastery skill amplification separate from flat skill amp at levels 1, 4, and 20', () => {
    const projection: OfficialProjection = { ...fixture,
      characters: [{ code: 6, name: '나딘', weapons: ['Bow'], baseStats: { skillAmp: 0 },
        levelGrowthStats: { skillAmp: 0 }, masteryBonuses: [{ weaponType: 'Bow', uniformSections: true,
          options: [{ name: 'AttackSpeedRatio', value: 0.04, uniform: true },
            { name: 'SkillAmpRatio', value: 0.046, uniform: true }] }] }],
      weaponTypeInfo: [{ weaponType: 'Bow', baseAttackSpeed: 0.6 }],
    };
    const data = createOfficialCatalog(projection);
    const equipment = emptyEpicEquipmentSelection();
    expect(data.characters[0].weaponMasteryBonuses?.[0]).toMatchObject({ weaponTypeId: 'bow',
      perLevel: { attackSpeedRatio: 0.04, skillAmpRatio: 0.046 } });
    for (const [level, speed, amp] of [[1, 4, 4.6], [4, 16, 18.4], [20, 80, 92]]) {
      const lines = calculateLumiStats(data, 'official:character:6', 'bow', equipment, 5, level);
      expect(lines.find((line) => line.key === 'attackSpeed')?.parts.find((part) => part.label === '무기 숙련도 증가')?.value)
        .toBeCloseTo(speed);
      expect(lines.find((line) => line.key === 'skillAmpMasteryRatio')?.knownSum).toBeCloseTo(amp);
      expect(summarizeLumiStats(lines).find((row) => row.key === 'skillAmp')?.tokens).toEqual([{ text: '0' }]);
    }
  });
  it('links base, growth, weapon-type speed, and per-character mastery to official IDs', () => {
    const withStats: OfficialProjection = { ...fixture,
      characters: [{ ...fixture.characters[0], baseStats: { attackPower: 36 },
        levelGrowthStats: { attackPower: 4.7 }, masteryBonuses: [{ weaponType: 'OneHandSword',
          uniformSections: true, options: [{ name: 'AttackSpeedRatio', value: 0.027, uniform: true },
            { name: 'IncreaseBasicAttackDamageRatio', value: 0.013, uniform: true }] }] }],
      weaponTypeInfo: [{ weaponType: 'OneHandSword', baseAttackSpeed: 0.63 }],
    };
    const data = createOfficialCatalog(withStats);
    expect(data.characters[0]).toMatchObject({ id: 'official:character:1',
      baseStats: { attackPower: 36 }, levelGrowthStats: { attackPower: 4.7 },
      weaponMasteryBonuses: [{ weaponTypeId: 'dagger', uniformSections: true,
        perLevel: { attackSpeedRatio: 0.027, basicAttackAmpRatio: 0.013 } }] });
    expect(data.weaponTypes.find((type) => type.id === 'dagger')?.baseAttackSpeed).toBe(0.63);
  });
  it('does not turn the Alley API flag into an unverified direct hyperloop departure', () => {
    const movementFixture: OfficialProjection = { ...fixture, areas: [...fixture.areas,
      { code: 70, name: '골목길', apiName: 'Alley', hasHyperloop: true },
      { code: 40, name: '개울', apiName: 'Stream', hasHyperloop: true }], adjacentAreas: [] };
    const data = createOfficialCatalog(movementFixture);
    expect(data.regions.find((region) => region.id === 'alley')?.hasHyperloop).toBe(false);
    expect(data.regions.find((region) => region.id === 'stream')?.hasHyperloop).toBe(true);
    const material = [{ itemId: 'official:item:3', name: '덧댄 가죽', quantity: 1,
      acquisition: 'container' as const, unitsPerAcquisition: 1, droneUnitsPerCall: 1 }];
    expect(evaluateOrderedRoute(material, ['alley', 'stream'], data.materialAvailability, data.regions)).toBeNull();
    expect(evaluateOrderedRoute(material, ['stream', 'alley'], data.materialAvailability, data.regions)).not.toBeNull();
  });
  it('uses official IDs while keeping verified recipe quantities and route membership', () => {
    const data = createOfficialCatalog(fixture);
    expect(data.metadata.officialIds.items.get('official:item:4')).toBe('4');
    expect(data.characters[0].supportedWeaponTypes).toEqual(['dagger', 'throw']);
    expect(data.equipment.find((item) => item.id === 'official:item:4')?.numericStats).toEqual({ defense: 17 });
    expect(data.tacticalSkills).toEqual([{ id: 30, name: '실험 전술' }]);
    expect(data.traits).toEqual([{ id: 7000601, name: '실험 핵심', group: 'Havoc', type: 'Core' }]);
    const calculation = calculateBasicMaterials([{ itemId: 'official:item:4', quantity: 1 }], data.items, data.recipes,
      [{ itemId: 'official:item:1', quantity: 1 }]);
    expect(calculation.basicMaterials).toEqual([{ itemId: 'official:item:3', name: '덧댄 가죽', quantity: 1 }]);
    const materials = calculation.basicMaterials.map((item) => acquisitionForBasicMaterialWithData(item, data));
    expect(recommendRoutes(materials, data.regions, data.materialAvailability, 1)[0]?.orderedRegionIds).toEqual(['harbor']);
  });
  it('uses the official equipment ingredients when old hand-entered ingredients differ', () => {
    const changed: OfficialProjection = { ...fixture, items: fixture.items.map((item) => item.code === 4 ? { ...item, ingredients: [1, 2] } : item) };
    expect(createOfficialCatalog(changed).recipes.find((recipe) => recipe.resultItemId === 'official:item:4')).toMatchObject({
      outputQuantity: 1, outputQuantitySource: 'user-confirmed-equipment-rule',
      ingredients: [{ itemId: 'official:item:1', quantity: 1 }, { itemId: 'official:item:2', quantity: 1 }],
    });
  });
});

const item = (code: number, name: string, kind: string, grade: string, slot: string | null,
  weaponType: string | null, ingredients: number[] = [], stats: Record<string, number> = {}) =>
  ({ code, name, kind, grade, slot, weaponType, ingredients, hasUnresolvedIngredient: false, stats });

const characterFixture: OfficialProjection = {
  fetchedAt: '2026-01-01T00:00:00.000Z',
  characters: [
    { code: 6, name: '나딘', weapons: ['CrossBow'] },
    { code: 44, name: '에키온', weapons: ['VFArm'] },
    { code: 51, name: '프리야', weapons: ['Guitar'] },
  ],
  items: [
    item(1, '셔츠', 'ItemArmor', 'Common', 'Chest', null),
    item(2, '운동화', 'ItemArmor', 'Common', 'Leg', null),
    item(3, '석궁', 'ItemWeapon', 'Common', 'Weapon', 'CrossBow'),
    item(4, '나뭇가지', 'ItemMisc', 'Common', null, null),
    item(5, '크로스보우', 'ItemWeapon', 'Uncommon', 'Weapon', 'CrossBow', [3, 4]),
    item(6, '쌍안경', 'ItemMisc', 'Common', null, null),
    item(7, '저격궁', 'ItemWeapon', 'Rare', 'Weapon', 'CrossBow', [5, 6]),
    item(8, '고무', 'ItemMisc', 'Common', null, null),
    item(9, '저격 크로스보우', 'ItemWeapon', 'Epic', 'Weapon', 'CrossBow', [7, 8]),
    item(10, '보급형 기타', 'ItemWeapon', 'Common', 'Weapon', 'Guitar'),
    item(11, '만개하는 선율', 'ItemArmor', 'Epic', 'Head', null, [1, 4], { skillAmp: 73 }),
    item(12, '데스애더퀸', 'ItemWeapon', 'Epic', 'Weapon', 'VFArm', [3, 4], { attackPower: 60 }),
    item(13, '블랙맘바킹', 'ItemWeapon', 'Epic', 'Weapon', 'VFArm', [3, 4], { attackPower: 50 }),
    item(14, '슈퍼사이드와인더', 'ItemWeapon', 'Epic', 'Weapon', 'VFArm', [3, 4], { attackPower: 68 }),
    item(15, '실험 옷', 'ItemArmor', 'Epic', 'Chest', null, [1, 8]),
    item(16, '실험 머리', 'ItemArmor', 'Epic', 'Head', null, [4, 6]),
    item(17, '실험 팔', 'ItemArmor', 'Epic', 'Arm', null, [6, 8]),
    item(18, '실험 다리', 'ItemArmor', 'Epic', 'Leg', null, [2, 4]),
    item(19, '실험 기타', 'ItemWeapon', 'Epic', 'Weapon', 'Guitar', [10, 4]),
  ],
  areas: [
    { code: 10, name: '항구', apiName: 'Harbor', hasHyperloop: false },
    { code: 20, name: '창고', apiName: 'Warehouse', hasHyperloop: true },
  ],
  adjacentAreas: [{ areaCode: 10, nearByAreaCode: 20 }, { areaCode: 20, nearByAreaCode: 10 }],
  gatheringAreas: [{ itemCode: 4, areaCodes: [20] }],
  spawns: [
    { areaCode: 10, itemCode: 6, group: 1 },
    { areaCode: 10, itemCode: 8, group: 1 },
    { areaCode: 20, itemCode: 6, group: 2 },
  ],
};

describe('character-specific official equipment', () => {
  const data = createOfficialCatalog(characterFixture);
  it('uses official adjacency, hyperloop origins, and verified gathering locations', () => {
    expect(data.regions.find((region) => region.id === 'harbor')).toMatchObject({
      adjacentRegionIds: ['warehouse'], hasHyperloop: false,
    });
    expect(data.regions.find((region) => region.id === 'warehouse')).toMatchObject({
      adjacentRegionIds: ['harbor'], hasHyperloop: false,
    });
    expect(data.fieldGatheringRules.find((rule) => rule.materialId === 'official:item:4')?.availableRegionIds)
      .toEqual(['warehouse']);
  });
  const nadine = 'official:character:6';
  const echion = 'official:character:44';
  const priya = 'official:character:51';

  it('resolves Nadine crossbow starter, materials and a route', () => {
    expect(data.startingInventory.commonWeaponByType.crossbow).toBe('official:item:3');
    const selection = { ...emptyEpicEquipmentSelection(), weapon: 'official:item:9' };
    const materials = calculateSelectedEquipmentMaterials(selection, 'crossbow', data, nadine).basicMaterials;
    expect(materials.map((entry) => [entry.name, entry.quantity])).toEqual([
      ['고무', 1], ['나뭇가지', 1], ['쌍안경', 1],
    ]);
    const acquired = materials.map((entry) => acquisitionForBasicMaterialWithData(entry, data));
    expect(recommendRoutes(acquired, data.regions, data.materialAvailability, 5)[0]?.orderedRegionIds).toEqual(['warehouse']);
  });

  it('automatically locks Priya head equipment and excludes its ingredients', () => {
    const selection = applyCharacterEquipmentRules(emptyEpicEquipmentSelection(), data, priya);
    expect(selection.head).toBe('official:item:11');
    expect(data.equipment.find((entry) => entry.id === selection.head)?.numericStats).toEqual({ skillAmp: 73 });
    expect(selectEpicEquipment(selection, 'head', null, 'guitar', data.equipment, priya)).toEqual(selection);
    expect(resetChangeableEquipment(selection, data, priya).head).toBe(selection.head);
    expect(calculateSelectedEquipmentMaterials(selection, 'guitar', data, priya).basicMaterials).toEqual([]);
    expect(epicEquipmentOptions(data.equipment, 'head', 'crossbow', nadine).map((entry) => entry.id)).not.toContain(selection.head);
    for (const route of [[], ['harbor'], ['warehouse']]) {
      const candidates = findCraftableEquipment(route, 'guitar', data.materialAvailability, data, priya);
      expect(candidates.head.direct.map(({ item }) => item.id)).toEqual([selection.head]);
      expect(candidates.head.oneDrone).toEqual([]);
    }
    const switched = applyCharacterEquipmentRules(selection, data, nadine);
    expect(switched.head).toBeNull();
  });

  it('offers three Echion passive variants with different official stats and no ingredients', () => {
    expect(startingInventoryForWeapon('vf-prosthetic', data, echion).map((entry) => entry.itemId))
      .toEqual(['official:item:1', 'official:item:2']);
    const choices = epicEquipmentOptions(data.equipment, 'weapon', 'vf-prosthetic', echion);
    expect(choices.map((entry) => entry.name)).toEqual(['데스애더퀸', '블랙맘바킹', '슈퍼사이드와인더']);
    expect(choices.map((entry) => entry.numericStats?.attackPower)).toEqual([60, 50, 68]);
    let selection = emptyEpicEquipmentSelection();
    for (const choice of choices) {
      selection = selectEpicEquipment(selection, 'weapon', choice.id, 'vf-prosthetic', data.equipment, echion);
      expect(selection.weapon).toBe(choice.id);
      expect(calculateSelectedEquipmentMaterials(selection, 'vf-prosthetic', data, echion).basicMaterials).toEqual([]);
    }
    expect(selectEpicEquipment(selection, 'weapon', null, 'vf-prosthetic', data.equipment, echion)).toEqual(selection);
    expect(epicEquipmentOptions(data.equipment, 'weapon', 'crossbow', nadine).some((entry) => entry.usage)).toBe(false);
    for (const route of [[], ['harbor'], ['warehouse']]) {
      const candidates = findCraftableEquipment(route, 'vf-prosthetic', data.materialAvailability, data, echion);
      expect(candidates.weapon.direct.map(({ item }) => item.id)).toEqual(choices.map((item) => item.id));
      expect(candidates.weapon.oneDrone).toEqual([]);
    }
    expect(resetChangeableEquipment(selection, data, echion).weapon).toBe(selection.weapon);
    expect(applyCharacterEquipmentRules(selection, data, nadine).weapon).toBeNull();
  });

  it('renders passive equipment without route errors in either equipment panel', () => {
    const noop = () => {};
    const priyaSelection = applyCharacterEquipmentRules(emptyEpicEquipmentSelection(), data, priya);
    const priyaCandidates = findCraftableEquipment(['warehouse'], 'guitar', data.materialAvailability, data, priya);
    const priyaMap = renderToStaticMarkup(createElement(CraftableEquipmentPanel, {
      candidates: priyaCandidates, equipment: data.equipment, characterId: priya,
      selection: priyaSelection, weaponTypeId: 'guitar', hasRoute: true, droneQuantities: {},
      onChange: noop, onReset: noop,
    }));
    const priyaGoal = renderToStaticMarkup(createElement(EquipmentSelectionPanel, {
      equipment: data.equipment, characterId: priya, selection: priyaSelection,
      weaponTypeId: 'guitar', onChange: noop, onReset: noop,
    }));
    for (const html of [priyaMap, priyaGoal]) {
      expect(html).toContain('만개하는 선율');
      expect(html).toContain('aria-disabled="true"');
      expect(html).not.toContain('현재 경로에서 제작 불가');
      expect(html).not.toContain('dropdown-trigger--unavailable');
    }
    const echionSelection = { ...emptyEpicEquipmentSelection(), weapon: 'official:item:12' };
    const echionMap = renderToStaticMarkup(createElement(CraftableEquipmentPanel, {
      candidates: findCraftableEquipment(['warehouse'], 'vf-prosthetic', data.materialAvailability, data, echion),
      equipment: data.equipment, characterId: echion, selection: echionSelection,
      weaponTypeId: 'vf-prosthetic', hasRoute: true, droneQuantities: {}, onChange: noop, onReset: noop,
    }));
    expect(echionMap).not.toContain('현재 경로에서 제작 불가');
    expect(echionMap).not.toContain('dropdown-trigger--unavailable');
    for (const name of ['데스애더퀸', '블랙맘바킹', '슈퍼사이드와인더']) expect(echionMap).toContain(name);
  });

  it('shares a verified multi-output intermediate across equipment and preserves surplus', () => {
    const extended: OfficialProjection = { ...characterFixture, items: [
      ...characterFixture.items,
      { ...item(20, '유리병', 'ItemMisc', 'Common', null, null), initialCount: 1 },
      { ...item(21, '돌멩이', 'ItemMisc', 'Common', null, null), initialCount: 1 },
      { ...item(22, '유리 조각', 'ItemMisc', 'Uncommon', null, null, [20, 21]), initialCount: 2 },
      item(23, '실험 머리', 'ItemArmor', 'Epic', 'Head', null, [22, 4]),
      item(24, '실험 팔', 'ItemArmor', 'Epic', 'Arm', null, [22, 6]),
      item(25, '실험 석궁', 'ItemWeapon', 'Epic', 'Weapon', 'CrossBow', [22, 8]),
    ] };
    const extendedData = createOfficialCatalog(extended);
    expect(extendedData.recipes.find((recipe) => recipe.resultItemId === 'official:item:22')).toMatchObject({
      outputQuantity: 2, outputQuantitySource: 'local-verified',
    });
    const two = { ...emptyEpicEquipmentSelection(), head: 'official:item:23', arm: 'official:item:24' };
    const twoResult = calculateSelectedEquipmentMaterials(two, 'crossbow', extendedData, nadine);
    expect(twoResult.basicMaterials.find((entry) => entry.name === '유리병')?.quantity).toBe(1);
    expect(twoResult.basicMaterials.find((entry) => entry.name === '돌멩이')?.quantity).toBe(1);
    const threeResult = calculateSelectedEquipmentMaterials({ ...two, weapon: 'official:item:25' }, 'crossbow', extendedData, nadine);
    expect(threeResult.basicMaterials.find((entry) => entry.name === '유리병')?.quantity).toBe(2);
    expect(threeResult.surplus).toContainEqual({ itemId: 'official:item:22', quantity: 1 });
    const mismatched: OfficialProjection = { ...extended, items: extended.items.map((entry) =>
      entry.code === 22 ? { ...entry, initialCount: 1 } : entry) };
    expect(createOfficialCatalog(mismatched).recipes.some((recipe) => recipe.resultItemId === 'official:item:22')).toBe(false);
  });
});

const loadedRoute: OfficialWeaponRoute = {
  id: 123, title: '나딘 실험 루트', characterCode: 6, weaponType: 8,
  weaponCodes: [9, 15, 16, 17, 18], paths: [10, 20], remoteTransferItemCodes: [8],
  tacticalSkillGroupCode: 4000000, traitCodes: [7000601],
  lateGameItemCodes: { '0': [9, 15, 16, 17, 18] }, skillPath: 't,q,w,e',
};

describe('official route import', () => {
  const data = createOfficialCatalog(characterFixture);

  it('maps official IDs and recalculates after equipment or route edits', () => {
    const imported = importOfficialWeaponRoute(loadedRoute, data);
    expect(imported).toMatchObject({ id: 123, title: '나딘 실험 루트',
      selection: { characterId: 'official:character:6', weaponTypeId: 'crossbow', equipment: {
        weapon: 'official:item:9', chest: 'official:item:15', head: 'official:item:16',
        arm: 'official:item:17', leg: 'official:item:18',
      } }, orderedRegionIds: ['harbor', 'warehouse'],
      remoteTransferItems: [{ itemId: 'official:item:8', name: '고무' }],
    });
    const before = calculateSelectedEquipmentMaterials(imported.selection.equipment, 'crossbow', data, imported.selection.characterId);
    const changed = selectEpicEquipment(imported.selection.equipment, 'weapon', null, 'crossbow', data.equipment, imported.selection.characterId);
    const after = calculateSelectedEquipmentMaterials(changed, 'crossbow', data, imported.selection.characterId);
    expect(after.basicMaterials.reduce((sum, entry) => sum + entry.quantity, 0))
      .toBeLessThan(before.basicMaterials.reduce((sum, entry) => sum + entry.quantity, 0));
    const acquired = before.basicMaterials.map((entry) => acquisitionForBasicMaterialWithData(entry, data));
    expect(recommendRoutes(acquired, data.regions, data.materialAvailability, 3).length).toBeGreaterThan(0);
    expect(findCraftableEquipment(['warehouse'], 'crossbow', data.materialAvailability, data, imported.selection.characterId))
      .not.toEqual(findCraftableEquipment(imported.orderedRegionIds, 'crossbow', data.materialAvailability, data, imported.selection.characterId));
  });

  it('keeps passive equipment rules and rejects unsupported routes without mutating a build', () => {
    const priya = importOfficialWeaponRoute({ ...loadedRoute, characterCode: 51, weaponType: 22,
      weaponCodes: [19, 15, 11, 17, 18], remoteTransferItemCodes: [] }, data);
    expect(priya.selection.equipment.head).toBe('official:item:11');
    expect(calculateSelectedEquipmentMaterials(priya.selection.equipment, 'guitar', data, priya.selection.characterId)
      .basicMaterials.some((entry) => entry.itemId === 'official:item:11')).toBe(false);
    const echion = importOfficialWeaponRoute({ ...loadedRoute, characterCode: 44, weaponType: 25,
      weaponCodes: [12, 15, 16, 17, 18], remoteTransferItemCodes: [] }, data);
    expect(echion.selection.equipment.weapon).toBe('official:item:12');
    const before = structuredClone(echion.selection);
    expect(() => importOfficialWeaponRoute({ ...loadedRoute, id: 999, paths: [999] }, data)).toThrow();
    expect(() => importOfficialWeaponRoute({ ...loadedRoute, weaponCodes: [9, 15, 11, 17, 18] }, data)).toThrow();
    expect(() => importOfficialWeaponRoute({ ...loadedRoute, remoteTransferItemCodes: [999] }, data)).toThrow();
    expect(echion.selection).toEqual(before);
  });
});
