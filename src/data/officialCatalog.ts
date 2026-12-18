import type { EquipmentSlot, GameData, Rarity, Trait, TraitGroup } from '../domain/models';
import { weaponTypes, type WeaponTypeId } from '../domain/weaponTypes';
import { localSnapshot } from './localSnapshot';
import { buildMaterialAvailability } from './materialAvailability';
import { regionMapPositions } from './regionMapPositions';
import { startingWeaponNames } from './startingWeaponNames';
import { createIconMetadata } from './iconMetadata';
import { hasVerifiedHyperloopDeparture } from './localRouteMovement';

export interface OfficialProjection {
  characters: { code: number; name: string; weapons: string[]; resource?: string | null;
    baseStats?: Record<string, number>; levelGrowthStats?: Record<string, number>;
    masteryBonuses?: { weaponType: string; uniformSections: boolean;
      options: { name: string; value: number; uniform: boolean }[] }[] }[];
  weaponTypeInfo?: { weaponType: string; baseAttackSpeed: number }[];
  items: { code: number; name: string; kind: string; grade: string; slot: string | null;
    weaponType: string | null; ingredients: number[]; hasUnresolvedIngredient: boolean;
    initialCount?: number | null; stats: Record<string, number> }[];
  areas: { code: number; name: string; apiName: string; hasHyperloop: boolean }[];
  adjacentAreas?: { areaCode: number; nearByAreaCode: number }[];
  gatheringAreas?: { itemCode: number; areaCodes: number[] }[];
  spawns: { areaCode: number; itemCode: number; group: number }[];
  fetchedAt: string;
  unavailableItemNames?: number;
  tacticalSkills?: { code: number; name: string | null; iconKey: string | null }[];
  traits?: { code: number; name: string | null; group: string; type: string }[];
}

const itemId = (code: number) => `official:item:${code}`;
const characterId = (code: number) => `official:character:${code}`;
const regionIdByCode = new Map<number, string>([
  [10, 'harbor'], [20, 'warehouse'], [30, 'pond'], [40, 'stream'], [50, 'beach'],
  [60, 'uptown'], [70, 'alley'], [80, 'gas-station'], [90, 'hotel'], [100, 'police-station'],
  [110, 'fire-station'], [120, 'hospital'], [130, 'temple'], [140, 'archery-range'],
  [150, 'cemetery'], [160, 'forest'], [170, 'factory'], [180, 'chapel'],
  [190, 'school'], [200, 'barge'],
]);
const aliases: Record<string, WeaponTypeId> = {
  OneHandSword: 'dagger', TwoHandSword: 'two-handed-sword', DualSword: 'dual-swords',
  AssaultRifle: 'assault-rifle', SniperRifle: 'sniper-rifle', VFProsthetic: 'vf-prosthetic',
  HighAngleFire: 'throw', DirectFire: 'shuriken', CrossBow: 'crossbow', VFArm: 'vf-prosthetic',
};
function weaponType(value: string | null): WeaponTypeId | undefined {
  if (!value) return undefined;
  return aliases[value] ?? weaponTypes.find((type) => type.en.replace(/[^A-Za-z]/g, '') === value)?.id;
}
const slotMap: Record<string, EquipmentSlot> = {
  Weapon: 'weapon', Chest: 'chest', Clothes: 'chest', Head: 'head', Arm: 'arm', Decoration: 'arm', Leg: 'leg',
};
const rarityMap: Record<string, Rarity> = {
  Common: 'common', Uncommon: 'uncommon', Rare: 'rare', Epic: 'epic', Legend: 'legendary', Mythic: 'mythic',
};

export function createOfficialCatalog(raw: OfficialProjection): GameData {
  const byCode = new Map(raw.items.map((item) => [item.code, item]));
  const uniqueCodeByName = new Map<string, number>();
  const ambiguousNames = new Set<string>();
  for (const item of raw.items) {
    if (uniqueCodeByName.has(item.name)) ambiguousNames.add(item.name);
    else uniqueCodeByName.set(item.name, item.code);
  }
  for (const name of ambiguousNames) uniqueCodeByName.delete(name);
  const localItemName = new Map(localSnapshot.items.map((item) => [item.id, item.name]));
  const priya = raw.characters.find((entry) => entry.name === '프리야');
  const echion = raw.characters.find((entry) => entry.name === '에키온');
  const specialDefinitions = [
    ...(priya ? [{ name: '만개하는 선율', grade: 'Epic', slot: 'Head', owner: characterId(priya.code),
      autoSelect: true, variantGroup: undefined, variantLabel: undefined }] : []),
    ...(echion ? [
      { name: '데스애더퀸', variantLabel: '데스에더 · 기본 공격형' },
      { name: '블랙맘바킹', variantLabel: '블랙맘바 · 탱커형' },
      { name: '슈퍼사이드와인더', variantLabel: '사이드와인더 · 스킬 공격형' },
    ].map(({ name, variantLabel }) => ({
      name, grade: 'Epic', slot: 'Weapon', owner: characterId(echion.code),
      autoSelect: false, variantGroup: 'echion-vf-arm', variantLabel,
    })) : []),
  ];
  for (const definition of specialDefinitions) {
    const matches = raw.items.filter((item) => item.name === definition.name && item.grade === definition.grade &&
      item.slot === definition.slot && (definition.slot !== 'Weapon' || item.weaponType === 'VFArm'));
    if (matches.length !== 1) throw new Error(`전용 장비 대응 실패: ${definition.name}`);
  }
  const equipment = raw.items.flatMap((item) => {
    const slot = slotMap[item.slot ?? ''];
    const rarity = rarityMap[item.grade];
    if (!slot || !rarity || !['ItemWeapon', 'ItemArmor'].includes(item.kind)) return [];
    const special = specialDefinitions.find((entry) => entry.name === item.name && entry.grade === item.grade &&
      entry.slot === item.slot && (entry.slot !== 'Weapon' || item.weaponType === 'VFArm'));
    return [{ id: itemId(item.code), name: item.name, rarity, slot,
      ...(slot === 'weapon' && weaponType(item.weaponType) ? { weaponTypeId: weaponType(item.weaponType) } : {}),
      numericStats: item.stats,
      ...(special ? { usage: { ownerCharacterId: special.owner, grantedAtStart: false,
        providedByPassive: true, autoSelect: special.autoSelect, lockedSlot: true,
        countsForCrafting: false, ...(special.variantGroup ? { variantGroup: special.variantGroup,
          variantLabel: special.variantLabel } : {}) } } : {}) }];
  });
  const masteryStatNames = {
    AttackSpeedRatio: 'attackSpeedRatio', SkillAmpRatio: 'skillAmpRatio',
    IncreaseBasicAttackDamageRatio: 'basicAttackAmpRatio', AttackPower: 'attackPower',
  } as const;
  const projectedWeaponTypes = weaponTypes.map((entry) => {
    const info = raw.weaponTypeInfo?.find((candidate) => weaponType(candidate.weaponType) === entry.id);
    return { ...entry, ...(info ? { baseAttackSpeed: info.baseAttackSpeed } : {}) };
  });
  const verifiedMaterialRecipes = localSnapshot.recipes.flatMap((recipe) => {
    const resultName = localItemName.get(recipe.resultItemId);
    const resultCode = resultName && uniqueCodeByName.get(resultName);
    if (!resultCode) return [];
    const official = byCode.get(resultCode);
    if (!official || official.kind !== 'ItemMisc' || official.hasUnresolvedIngredient ||
      recipe.ingredients.length !== official.ingredients.length ||
      (official.initialCount !== undefined && official.initialCount !== null && official.initialCount !== recipe.outputQuantity)) return [];
    const ingredients = recipe.ingredients.map((entry) => {
      const name = localItemName.get(entry.itemId);
      const code = name && uniqueCodeByName.get(name);
      return code ? { itemId: itemId(code), quantity: entry.quantity, code } : null;
    });
    if (ingredients.some((entry) => !entry) ||
      ingredients.some((entry) => !official.ingredients.includes(entry!.code))) return [];
    return [{ resultItemId: itemId(resultCode), outputQuantity: recipe.outputQuantity,
      outputQuantitySource: 'local-verified' as const,
      ingredients: ingredients.map((entry) => ({ itemId: entry!.itemId, quantity: entry!.quantity })) }];
  });
  const equipmentRecipes = raw.items.flatMap((item) => {
    if (!['ItemWeapon', 'ItemArmor'].includes(item.kind) || item.grade === 'Common' ||
      specialDefinitions.some((entry) => entry.name === item.name && entry.grade === item.grade && entry.slot === item.slot) ||
      item.hasUnresolvedIngredient || item.ingredients.length !== 2 ||
      item.ingredients.some((code) => !byCode.has(code))) return [];
    return [{ resultItemId: itemId(item.code), outputQuantity: 1,
      outputQuantitySource: 'user-confirmed-equipment-rule' as const,
      ingredients: item.ingredients.map((code) => ({ itemId: itemId(code), quantity: 1 })) }];
  });
  const forceCore = raw.items.find((item) => item.name === '포스 코어' && item.kind === 'ItemMisc' &&
    item.grade === 'Epic' && item.ingredients.length === 2 && !item.hasUnresolvedIngredient &&
    item.ingredients.every((code) => byCode.has(code)));
  const forceCoreRecipe = forceCore && (forceCore.initialCount == null || forceCore.initialCount === 1) ? [{
    resultItemId: itemId(forceCore.code), outputQuantity: 1, outputQuantitySource: 'verified-reference' as const,
    ingredients: forceCore.ingredients.map((code) => ({ itemId: itemId(code), quantity: 1 })),
  }] : [];
  const recipes = [...verifiedMaterialRecipes, ...forceCoreRecipe, ...equipmentRecipes];
  const regionIdForCode = (code: number) => regionIdByCode.get(code);
  const officialRegions = raw.areas.flatMap((area) => {
    const id = regionIdByCode.get(area.code);
    if (!id || !regionMapPositions[id]) return [];
    const itemCodes = [...new Set(raw.spawns.filter((spawn) => spawn.areaCode === area.code).map((spawn) => spawn.itemCode))];
    const adjacentRegionIds = [...new Set((raw.adjacentAreas ?? []).filter((edge) => edge.areaCode === area.code)
      .map((edge) => regionIdForCode(edge.nearByAreaCode)).filter((neighbor): neighbor is string => !!neighbor))];
    // Area marks Alley as installed, but player verification found no directly usable device there.
    // Require both the live flag and verified departure access; border access must include its neighbor.
    return [{ id, name: area.name, hasHyperloop: area.hasHyperloop === true && hasVerifiedHyperloopDeparture(id), adjacentRegionIds,
      ...(id === 'police-station' && adjacentRegionIds.includes('temple') ? { boundaryHyperloopRegionId: 'temple' } : {}),
      items: itemCodes.flatMap((code) => {
      const item = byCode.get(code);
      return item ? [{ itemId: itemId(code), itemName: item.name, quantity: 0 }] : [];
    }) }];
  });
  const availableRegionIds = new Set(officialRegions.map((region) => region.id));
  const fieldGatheringRules = localSnapshot.fieldGatheringRules.flatMap((rule) => {
    const name = localItemName.get(rule.materialId);
    const code = name && uniqueCodeByName.get(name);
    if (!code) return [];
    const matchedRegionIds = raw.gatheringAreas
      ? [...new Set(raw.gatheringAreas.filter((entry) => entry.itemCode === code)
        .flatMap((entry) => entry.areaCodes.map(regionIdForCode).filter((id): id is string => !!id)))]
      : rule.availableRegionIds.filter((id) => availableRegionIds.has(id));
    return matchedRegionIds.length ? [{ materialId: itemId(code), availableRegionIds: matchedRegionIds }] : [];
  });
  const starting = localSnapshot.startingInventory;
  function mappedItem(id: string): string | undefined {
    const name = localItemName.get(id);
    const code = name && uniqueCodeByName.get(name);
    return code ? itemId(code) : undefined;
  }
  const commonWeaponByType = Object.fromEntries(Object.entries(startingWeaponNames).flatMap(([type, name]) => {
    const matches = raw.items.filter((entry) => entry.name === name && entry.kind === 'ItemWeapon' &&
      entry.grade === 'Common' && weaponType(entry.weaponType) === type);
    return matches.length === 1 ? [[type, itemId(matches[0].code)]] : [];
  }));
  const officialIds = {
    characters: new Map(raw.characters.map((entry) => [characterId(entry.code), String(entry.code)])),
    items: new Map([
      ...raw.items.map((entry) => [itemId(entry.code), String(entry.code)] as const),
      ...localSnapshot.items.flatMap((entry) => {
        const code = uniqueCodeByName.get(entry.name);
        const official = code && byCode.get(code);
        if (!official || rarityMap[official.grade] !== entry.rarity) return [];
        const localEquipment = localSnapshot.equipment.find((item) => item.id === entry.id);
        if (localEquipment && slotMap[official.slot ?? ''] !== localEquipment.slot) return [];
        return [[entry.id, String(code)] as const];
      }),
    ]),
    regions: new Map(raw.areas.flatMap((entry) => {
      const id = regionIdByCode.get(entry.code);
      return id ? [[id, String(entry.code)] as const] : [];
    })),
  };
  return {
    tacticalSkills: (raw.tacticalSkills ?? []).filter((entry) => !!entry.name)
      .map((entry) => ({ id: entry.code, name: entry.name! }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    traits: (raw.traits ?? []).filter((entry) => !!entry.name &&
      ['Core', 'Sub1', 'Sub2'].includes(entry.type) &&
      ['Havoc', 'Fortification', 'Chaos', 'Support'].includes(entry.group))
      .map((entry) => ({ id: entry.code, name: entry.name!, group: entry.group as TraitGroup, type: entry.type as Trait['type'] }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    icons: createIconMetadata({
      characters: raw.characters.map((entry) => ({ id: characterId(entry.code), name: entry.name,
        supportedWeaponTypes: [], resource: entry.resource })),
      weaponTypes,
      items: raw.items.map((entry) => ({ id: itemId(entry.code), name: entry.name })),
      tacticalSkills: raw.tacticalSkills,
      traits: raw.traits,
    }),
    metadata: { source: 'official-api', snapshotRevision: null, patchVersion: null,
      excludedOfficialItems: raw.unavailableItemNames ?? 0,
      sources: { characters: 'official API Character, CharacterLevelUpStat, CharacterMastery, MasteryStat, WeaponTypeInfo and Korean l10n',
        equipment: 'official API ItemWeapon, ItemArmor and Korean l10n',
        materials: 'official API item tables and Korean l10n', recipes: 'official makeMaterial1/2; equipment output 1 from player-confirmed rule; intermediate output from verified references checked against initialCount where available',
        regions: 'official API Area, NearByArea and ItemSpawn; spawn presence only',
        fieldGathering: raw.gatheringAreas ? 'official NaviCollectAndHunt locations for verified field materials' : 'player-provided rules',
        startingInventory: 'weapon-type starter references matched to live official Common item IDs; shirt and shoes from player reference' }, officialIds },
    characters: raw.characters.map((entry) => ({ id: characterId(entry.code), name: entry.name,
      supportedWeaponTypes: [...new Set(entry.weapons.map((type) => weaponType(type)).filter((type): type is WeaponTypeId => !!type))],
      ...(entry.baseStats ? { baseStats: entry.baseStats } : {}),
      ...(entry.levelGrowthStats ? { levelGrowthStats: entry.levelGrowthStats } : {}),
      weaponMasteryBonuses: (entry.masteryBonuses ?? []).flatMap((bonus) => {
        const id = weaponType(bonus.weaponType);
        if (!id) return [];
        const recognized = bonus.options.filter((option) => option.name in masteryStatNames);
        const perLevel = Object.fromEntries(recognized.map((option) =>
          [masteryStatNames[option.name as keyof typeof masteryStatNames], option.value]));
        return [{ weaponTypeId: id, perLevel,
          uniformSections: bonus.uniformSections && recognized.length === bonus.options.length }];
      }),
    }))
      .filter((entry) => entry.supportedWeaponTypes.length > 0),
    weaponTypes: projectedWeaponTypes, equipment,
    materials: raw.items.filter((entry) => !['ItemWeapon', 'ItemArmor'].includes(entry.kind))
      .map((entry) => ({ id: itemId(entry.code), name: entry.name, rarity: rarityMap[entry.grade] ?? 'common',
        acquisition: fieldGatheringRules.some((rule) => rule.materialId === itemId(entry.code)) ? 'field' as const
          : officialRegions.some((region) => region.items.some((item) => item.itemId === itemId(entry.code))) ? 'container' as const : 'unspecified' as const })),
    items: raw.items.map((entry) => ({ id: itemId(entry.code), name: entry.name, rarity: rarityMap[entry.grade] ?? 'common',
      isBasicMaterial: entry.kind === 'ItemMisc' && entry.ingredients.length === 0 && !entry.hasUnresolvedIngredient })),
    recipes,
    startingInventory: { commonWeaponByType, shirtItemId: mappedItem(starting.shirtItemId) ?? '',
      sneakersItemId: mappedItem(starting.sneakersItemId) ?? '' },
    regions: officialRegions,
    fieldGatheringRules,
    materialAvailability: buildMaterialAvailability(officialRegions, fieldGatheringRules),
    acquisitionUnits: { ...localSnapshot.acquisitionUnits,
      byItemId: new Map([...localSnapshot.acquisitionUnits.byItemId].flatMap(([id, count]) => {
        const mapped = mappedItem(id); return mapped ? [[mapped, count] as const] : [];
      })) },
  };
}
