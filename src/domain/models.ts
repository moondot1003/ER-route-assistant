import type { WeaponTypeId } from './weaponTypes';

export type DataSource = 'mock' | 'official-api';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type EquipmentSlot = 'weapon' | 'chest' | 'head' | 'arm' | 'leg';
export type EquipmentSelection = Record<EquipmentSlot, string | null>;
export type EpicEquipmentSelection = EquipmentSelection;

export interface Character {
  id: string;
  name: string;
  supportedWeaponTypes: WeaponTypeId[];
  baseStats?: Readonly<Record<string, number>>;
  levelGrowthStats?: Readonly<Record<string, number>>;
  weaponMasteryBonuses?: readonly WeaponMasteryBonus[];
}

export interface WeaponMasteryBonus {
  weaponTypeId: WeaponTypeId;
  perLevel: Readonly<Partial<Record<'attackSpeedRatio' | 'skillAmpRatio' | 'basicAttackAmpRatio' | 'attackPower', number>>>;
  /** A changing section rate cannot be projected without verified level boundaries. */
  uniformSections: boolean;
}

export interface TacticalSkill { id: number; name: string }
export type TraitGroup = 'Havoc' | 'Fortification' | 'Chaos' | 'Support';
export interface Trait { id: number; name: string; group: TraitGroup; type: 'Core' | 'Sub1' | 'Sub2' }

export interface IconMetadata {
  id: string;
  name: string;
  imageUrl: string | null;
  /** Verified source field, not a guessed public URL. */
  assetKey: string | null;
}

export interface GameIcons {
  characters: ReadonlyMap<string, IconMetadata>;
  weaponTypes: ReadonlyMap<WeaponTypeId, IconMetadata>;
  items: ReadonlyMap<string, IconMetadata>;
  tacticalSkills: ReadonlyMap<number, IconMetadata>;
  traits: ReadonlyMap<number, IconMetadata>;
  skills: ReadonlyMap<string, IconMetadata>;
}

export interface Equipment {
  id: string;
  name: string;
  rarity: Rarity;
  slot: EquipmentSlot;
  weaponTypeId?: WeaponTypeId;
  statBonuses?: Partial<Record<'attackPower' | 'attackSpeed' | 'defense' | 'hp' | 'cooldownReduction', number>>;
  /** Raw source text stays available until individual values are verified. */
  visibleStatText?: readonly string[];
  numericStats?: Partial<Record<string, number>>;
  uniqueEffects?: readonly { id?: string; name: string; description: string }[];
  usage?: {
    ownerCharacterId: string;
    grantedAtStart: boolean;
    providedByPassive: boolean;
    autoSelect: boolean;
    lockedSlot: boolean;
    countsForCrafting: boolean;
    variantGroup?: string;
    variantLabel?: string;
  };
}

export interface ContainerMaterial {
  id: string;
  name: string;
  acquisition: 'container';
  unitsPerSuccessfulDrop: number;
}

export interface FieldMaterial {
  id: string;
  name: string;
  acquisition: 'field';
}

export type Material = ContainerMaterial | FieldMaterial;
export type CraftingIngredient = { itemId: string; quantity: number };

export interface CraftingRecipe {
  resultItemId: string;
  outputQuantity: number;
  ingredients: CraftingIngredient[];
  outputQuantitySource?: 'user-confirmed-equipment-rule' | 'local-verified' | 'verified-reference';
}

export interface StartingInventoryDefinition {
  commonWeaponByType: Partial<Record<WeaponTypeId, string>>;
  shirtItemId: string;
  sneakersItemId: string;
}

export interface AreaMaterialAvailability {
  materialId: string;
  availableUnits: number | null;
}

export interface ContainerGroup {
  id: string;
  // null means that group-specific quantity has not been verified.
  materials: AreaMaterialAvailability[];
}

export interface LootArea {
  id: string;
  name: string;
  containerMaterials: AreaMaterialAvailability[];
  fieldMaterials: AreaMaterialAvailability[];
  containerGroups: ContainerGroup[];
  adjacentAreaIds: string[];
  hasHyperloop: boolean;
  destinationSpawnPoints?: [string, string, string, string];
}

export interface DroneDelivery {
  materialId: string;
  quantity: number;
  equipmentSlot?: EquipmentSlot;
}

export interface RouteSelection {
  characterId: string;
  weaponTypeId: WeaponTypeId;
  epicEquipmentIds: Record<EquipmentSlot, string>;
  orderedAreaIds: string[];
  droneDelivery?: DroneDelivery;
}

export interface Catalog {
  source: DataSource;
  characters: Character[];
  equipment: Equipment[];
  materials: Material[];
  recipes: CraftingRecipe[];
  startingInventory: StartingInventoryDefinition;
  areas: LootArea[];
}

export interface GameData {
  icons: GameIcons;
  tacticalSkills: readonly TacticalSkill[];
  traits: readonly Trait[];
  metadata: {
    source: 'local-snapshot' | 'official-api';
    snapshotRevision: string | null;
    patchVersion: string | null;
    excludedOfficialItems?: number;
    sources: Readonly<Record<'characters' | 'equipment' | 'materials' | 'recipes' | 'regions' | 'fieldGathering' | 'startingInventory', string>>;
    /** An absent mapping means the official ID has not been verified. */
    officialIds: {
      characters: ReadonlyMap<string, string>;
      items: ReadonlyMap<string, string>;
      regions: ReadonlyMap<string, string>;
    };
  };
  characters: readonly Character[];
  weaponTypes: readonly { id: WeaponTypeId; en: string; ko: string; baseAttackSpeed?: number }[];
  equipment: readonly Equipment[];
  materials: readonly { id: string; name: string; rarity: Rarity; acquisition: 'container' | 'field' | 'unspecified' }[];
  items: readonly { id: string; name: string; rarity: Rarity; isBasicMaterial?: boolean }[];
  recipes: readonly CraftingRecipe[];
  startingInventory: StartingInventoryDefinition;
  regions: readonly { id: string; name: string; items: readonly { itemId: string; itemName: string; quantity: number }[];
    adjacentRegionIds?: readonly string[]; hasHyperloop?: boolean; boundaryHyperloopRegionId?: string }[];
  fieldGatheringRules: readonly { materialId: string; availableRegionIds: readonly string[] }[];
  materialAvailability: ReadonlyMap<string, ReadonlySet<string>>;
  acquisitionUnits: {
    containerDefault: number;
    fieldDefault: number;
    byItemId: ReadonlyMap<string, number>;
  };
}
