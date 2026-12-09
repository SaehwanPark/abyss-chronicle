import type {
  AffixDefinition,
  ContentItemDefinition,
  ContentPack,
} from '../content/schema.ts';
import { createRng, pick, type RngState } from './rng.ts';
import { rollEquipmentInstance } from './loot.ts';
import type {
  FloorForge,
  ForgeTier,
  ForgeTierOffer,
  ItemInstance,
  ItemRarity,
} from './types.ts';

const FORGE_COSTS: Readonly<Record<ForgeTier, number>> = {
  magic: 5,
  rare: 10,
  unique: 18,
};

const RARITY_SHARD_YIELD: Readonly<Record<ItemRarity, number>> = {
  common: 1,
  magic: 2,
  rare: 4,
  unique: 8,
};

function isApplicableAffix(
  def: ContentItemDefinition,
  affix: AffixDefinition,
  stage: number,
): boolean {
  const itemKind = def.kind === 'consumable' ? undefined : def.kind;
  return (
    affix.minDepth <= stage &&
    itemKind !== undefined &&
    affix.appliesTo.includes(itemKind) &&
    (!affix.weaponTypes ||
      (def.weaponType !== undefined && affix.weaponTypes.includes(def.weaponType)))
  );
}

function canRollTier(
  def: ContentItemDefinition,
  tier: ForgeTier,
  stage: number,
  content: ContentPack,
): boolean {
  if (tier === 'unique') return Boolean(def.isUnique && def.forgeOnly);
  const applicable = [...content.affixes.values()].filter((affix) =>
    isApplicableAffix(def, affix, stage),
  );
  if (tier === 'magic') return applicable.length > 0;
  return (
    applicable.some((affix) => affix.slot === 'prefix') &&
    applicable.some((affix) => affix.slot === 'suffix')
  );
}

function pickDefinition(
  rng: RngState,
  pool: readonly ContentItemDefinition[],
): { readonly chosen: ContentItemDefinition | undefined; readonly rng: RngState } {
  if (pool.length === 0) return { chosen: undefined, rng };
  const result = pick(rng, pool);
  return { chosen: result.value, rng: result.next };
}

function selectForgeDefinitions(
  seed: string,
  forgeId: string,
  tier: ForgeTier,
  stage: number,
  classId: string,
  content: ContentPack,
): readonly ContentItemDefinition[] {
  const pool = [...content.items.values()].filter(
    (def) =>
      (def.kind === 'weapon' || def.kind === 'armor') &&
      def.minDepth <= stage &&
      (tier === 'unique' ? Boolean(def.isUnique && def.forgeOnly) : !def.isUnique) &&
      canRollTier(def, tier, stage, content),
  );
  const classDef = content.classes.get(classId);
  const preferredWeaponType = classDef?.startingItemIds
    .map((itemId) => content.items.get(itemId))
    .find((item) => item?.kind === 'weapon')?.weaponType;
  const preferredWeapons = pool.filter(
    (def) => def.kind === 'weapon' && def.weaponType === preferredWeaponType,
  );
  const armor = pool.filter((def) => def.kind === 'armor');
  const otherWeapons = pool.filter(
    (def) => def.kind === 'weapon' && def.weaponType !== preferredWeaponType,
  );
  const groups = [
    preferredWeapons.length > 0 ? preferredWeapons : pool.filter((def) => def.kind === 'weapon'),
    armor,
    otherWeapons,
  ];

  let rng = createRng(`${seed}::forge::${forgeId}::${stage}::${classId}::${tier}`);
  const selected: ContentItemDefinition[] = [];
  for (const group of groups) {
    const remaining = group.filter(
      (def) => !selected.some((entry) => entry.id === def.id),
    );
    const result = pickDefinition(rng, remaining);
    rng = result.rng;
    if (result.chosen) selected.push(result.chosen);
  }
  while (selected.length < 3) {
    const remaining = pool.filter(
      (def) => !selected.some((entry) => entry.id === def.id),
    );
    if (remaining.length === 0) break;
    const result = pickDefinition(rng, remaining);
    rng = result.rng;
    if (!result.chosen) break;
    selected.push(result.chosen);
  }
  return selected;
}

function createTierOffer(
  seed: string,
  forgeId: string,
  stage: number,
  classId: string,
  content: ContentPack,
  tier: ForgeTier,
): ForgeTierOffer {
  const definitions = selectForgeDefinitions(
    seed,
    forgeId,
    tier,
    stage,
    classId,
    content,
  );
  const choices: ItemInstance[] = definitions.map((def) =>
    rollEquipmentInstance(
      createRng(`${seed}::forge-item::${forgeId}::${stage}::${tier}::${def.id}`),
      content,
      def,
      stage,
      `forge-${forgeId}-${tier}-${def.id}`,
      tier,
    ).item,
  );
  return { tier, cost: FORGE_COSTS[tier], choices };
}

export function getReforgeShardValue(item: Pick<ItemInstance, 'rarity'>): number {
  return RARITY_SHARD_YIELD[item.rarity ?? 'common'];
}

/** Creates fixed station offers without advancing the run's combat RNG. */
export function createFloorForge(
  seed: string,
  forgeId: string,
  pos: FloorForge['pos'],
  stage: number,
  classId: string,
  content: ContentPack,
): FloorForge {
  const offers: readonly ForgeTierOffer[] = (['magic', 'rare', 'unique'] as const).map(
    (tier) => createTierOffer(seed, forgeId, stage, classId, content, tier),
  );
  return { id: forgeId, pos, stage, remainingUses: 1, offers };
}

/** One alternative value is fixed from the strongest candidate in that offer. */
export function getRewardShardAlternative(
  choices: readonly ItemInstance[],
): number {
  return choices.reduce(
    (best, item) => Math.max(best, getReforgeShardValue(item)),
    0,
  );
}
