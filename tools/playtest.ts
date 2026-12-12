import {
  findKnownPath,
  GameSession,
  type PlayerObservation,
} from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import type { ContentPack } from '../src/content/schema.ts';
import {
  chebyshevDistance,
  directionBetween,
  DIRECTIONS,
  formatDeathCause,
  itemPerformanceSignature,
  MAX_INVENTORY_SIZE,
  offsetCoord,
  resolveSkillAreaAndTargets,
} from '../src/engine/index.ts';
import { isKnownHazardTile } from '../src/application/session.ts';
import type { GameAction, GameEvent, ItemInstance } from '../src/engine/types.ts';

export type PolicyName =
  | 'aggressive'
  | 'defensive'
  | 'resource_conserving'
  | 'exploration_focused';

export interface PlaytestRunOptions {
  readonly majorRewardRepeatWeighting?: 'normal' | 'uniform' | undefined;
  readonly forgePolicy?: 'skip' | 'opportunistic' | undefined;
  readonly firstRouteNodeId?: string | undefined;
}

interface PolicyOptions extends PlaytestRunOptions {
  readonly visitedForges?: ReadonlySet<string>;
}

export interface RunMetric {
  readonly seed: string;
  readonly classId: string;
  readonly policy: PolicyName;
  readonly status: PlayerObservation['status'];
  readonly turns: number;
  readonly maxFloorReached: number;
  readonly relicCollected: boolean;
  readonly level: number;
  readonly gold: number;
  readonly reforgeShards: number;
  readonly visitedNodeIds: readonly string[];
  readonly collectedSealCount: number;
  readonly experience: PlaytestExperienceMetric;
  readonly deathCauseText?: string | undefined;
}

export interface PlaytestExperienceMetric {
  readonly majorRewardOffers: number;
  readonly majorRewardCandidates: number;
  readonly worthwhileMajorRewardOffers: number;
  readonly worthwhileMajorRewardCandidates: number;
  readonly worthlessMajorRewardOffers: number;
  readonly longestWorthlessRewardStreak: number;
  readonly repeatedPerformanceSignatureCandidates: number;
  readonly ownedPerformanceSignatureCandidates: number;
  readonly uniqueRewardCandidates: number;
  readonly repeatedUniqueRewardCandidates: number;
  readonly ownedUniqueRewardCandidates: number;
  readonly previouslyAcquiredUniqueRewardCandidates: number;
  readonly equipmentPickedUp: number;
  readonly equipmentRewarded: number;
  readonly rewardItemsEquippedWithin10Turns: number;
  readonly rewardItemsObservedWithin10Turns: number;
  readonly rewardItemEquippedTurns: number;
  readonly equipmentBought: number;
  readonly equipmentEquipped: number;
  readonly equippedItemTurns: number;
  readonly uniqueEffectItemTurns: number;
  readonly uniqueEffectAttackEvents: number;
  readonly uniqueEffectTriggers: number;
  readonly commonEquipmentAcquired: number;
  readonly magicEquipmentAcquired: number;
  readonly rareEquipmentAcquired: number;
  readonly uniqueEquipmentAcquired: number;
  readonly riskyEncounterOpportunities: number;
  readonly riskyEncounterAccepted: number;
  readonly riskyEncountersWithMajorReward: number;
  readonly shopsVisited: number;
  readonly shopEquipmentOffers: number;
  readonly shopPurchases: number;
  readonly inventoryCleanupActions: number;
  readonly shardsEarned: number;
  readonly shardsSpent: number;
  readonly rewardShardConversions: number;
  readonly salvagedItems: number;
  readonly forgeCrafts: number;
  readonly forgeLocationsSeen: number;
  readonly forgeLocationsVisited: number;
  readonly forgeCraftOpportunities: number;
  readonly goldSpent: number;
  readonly goldEarned: number;
}

function scoreEquipmentUpgrade(
  candidate: NonNullable<PlayerObservation['player']['equippedWeapon']>,
  obs: PlayerObservation,
): number {
  if (obs.classId === 'ranger') {
    if (candidate.kind === 'weapon' && candidate.weaponType !== 'bow') return -999;
    const preview = obs.equipmentPreviews.find((item) => item.itemId === candidate.id);
    if (!preview) return -999;
    return (
      (preview.after.rangedPower - preview.before.rangedPower) * 10 +
      (preview.after.defense - preview.before.defense) * 3 +
      (preview.after.maxStamina - preview.before.maxStamina) * 2 +
      (preview.after.maxHp - preview.before.maxHp)
    );
  }
  if (obs.classId === 'pyromancer') {
    if (candidate.kind === 'weapon' && candidate.weaponType !== 'staff') return -999;
    const preview = obs.equipmentPreviews.find((item) => item.itemId === candidate.id);
    if (!preview) return -999;
    return (
      (preview.after.spellPower - preview.before.spellPower) * 10 +
      (preview.after.maxMana - preview.before.maxMana) * 2 +
      (preview.after.defense - preview.before.defense) * 3 +
      (preview.after.maxHp - preview.before.maxHp)
    );
  }
  if (
    candidate.kind === 'weapon' &&
    (candidate.weaponType === 'bow' || candidate.weaponType === 'staff')
  ) {
    return -999;
  }
  const preview = obs.equipmentPreviews.find((item) => item.itemId === candidate.id);
  if (!preview) return -999;
  return (
    (preview.after.meleePower - preview.before.meleePower) * 10 +
    (preview.after.defense - preview.before.defense) * 5 +
    (preview.after.maxHp - preview.before.maxHp) * 2 +
    (preview.after.spellPower - preview.before.spellPower) *
      (obs.classId === 'paladin' ? 2 : 0)
  );
}

function bestAffordableShopUpgrade(
  observation: PlayerObservation,
): NonNullable<PlayerObservation['visibleShop']>['stock'][number] | null {
  const shop = observation.visibleShop;
  if (
    !shop ||
    (!observation.unlimitedInventory && observation.player.inventory.length >= 12)
  ) {
    return null;
  }
  return (
    shop.stock
      .filter(
        (stock) =>
          !stock.sold &&
          observation.gold >= stock.price &&
          (stock.item.kind === 'weapon' || stock.item.kind === 'armor') &&
          scoreEquipmentUpgrade(stock.item, observation) > 0,
      )
      .sort(
        (left, right) =>
          scoreEquipmentUpgrade(right.item, observation) -
          scoreEquipmentUpgrade(left.item, observation),
      )[0] ?? null
  );
}

function hasUniqueEquipmentEffect(item: ItemInstance | null): boolean {
  return Boolean(
    item?.rarity === 'unique' &&
      (item.onHitStatusId ||
        (item.onKillHealHp ?? 0) > 0 ||
        (item.onKillGainMana ?? 0) > 0 ||
        (item.extraMeleeHit ?? 0) > 0 ||
        (item.shootPierceCount ?? 0) > 0 ||
        (item.aoeRadiusBonus ?? 0) > 0),
  );
}

function majorRewardCandidateHasValue(
  item: ItemInstance,
  observation: PlayerObservation,
  ownedSignatures: ReadonlySet<string>,
): boolean {
  if (ownedSignatures.has(itemPerformanceSignature(item))) return false;
  const preview = observation.equipmentPreviews.find(
    (candidate) => candidate.itemId === item.id,
  );
  if (!preview) return false;
  const { before, after } = preview;
  const mainPowerGain = observation.classId === 'ranger'
    ? after.rangedPower - before.rangedPower
    : observation.classId === 'pyromancer'
      ? after.spellPower - before.spellPower
      : after.meleePower - before.meleePower;
  const weaponRoleChanged = before.weaponType !== after.weaponType;
  if (weaponRoleChanged) return true;
  const numericGains = [
    mainPowerGain,
    after.defense - before.defense,
    after.maxHp - before.maxHp,
    after.maxMana - before.maxMana,
    after.maxStamina - before.maxStamina,
    after.fireResist - before.fireResist,
    after.poisonResist - before.poisonResist,
  ];
  return (
    numericGains.some((gain) => gain > 0) ||
    after.shootRange > before.shootRange ||
    preview.effectChanges.some((effect) => effect.kind !== 'lost')
  );
}

/**
 * Counts experience observations and public GameEvents without reading game state.
 * The recorder is per run so repeated offers and equipment ownership stay scoped to that run.
 */
export class PlaytestExperienceRecorder {
  private readonly metrics = {
    majorRewardOffers: 0,
    majorRewardCandidates: 0,
    worthwhileMajorRewardOffers: 0,
    worthwhileMajorRewardCandidates: 0,
    worthlessMajorRewardOffers: 0,
    longestWorthlessRewardStreak: 0,
    repeatedPerformanceSignatureCandidates: 0,
    ownedPerformanceSignatureCandidates: 0,
    uniqueRewardCandidates: 0,
    repeatedUniqueRewardCandidates: 0,
    ownedUniqueRewardCandidates: 0,
    previouslyAcquiredUniqueRewardCandidates: 0,
    equipmentPickedUp: 0,
    equipmentRewarded: 0,
    rewardItemsEquippedWithin10Turns: 0,
    rewardItemsObservedWithin10Turns: 0,
    rewardItemEquippedTurns: 0,
    equipmentBought: 0,
    equipmentEquipped: 0,
    equippedItemTurns: 0,
    uniqueEffectItemTurns: 0,
    uniqueEffectAttackEvents: 0,
    uniqueEffectTriggers: 0,
    commonEquipmentAcquired: 0,
    magicEquipmentAcquired: 0,
    rareEquipmentAcquired: 0,
    uniqueEquipmentAcquired: 0,
    riskyEncounterOpportunities: 0,
    riskyEncounterAccepted: 0,
    riskyEncountersWithMajorReward: 0,
    shopsVisited: 0,
    shopEquipmentOffers: 0,
    shopPurchases: 0,
    inventoryCleanupActions: 0,
    shardsEarned: 0,
    shardsSpent: 0,
    rewardShardConversions: 0,
    salvagedItems: 0,
    forgeCrafts: 0,
    forgeLocationsSeen: 0,
    forgeLocationsVisited: 0,
    forgeCraftOpportunities: 0,
    goldSpent: 0,
    goldEarned: 0,
  };

  private readonly knownItems = new Map<string, ItemInstance>();
  private readonly acquiredUniqueDefs = new Set<string>();
  private readonly presentedUniqueDefs = new Set<string>();
  private readonly seenRewardOffers = new Set<string>();
  private readonly seenPerformanceSignatures = new Set<string>();
  private readonly seenEncounters = new Set<string>();
  private readonly seenShops = new Set<string>();
  private readonly seenShopEquipment = new Set<string>();
  private readonly seenForgeLocations = new Set<string>();
  private readonly visitedForgeLocations = new Set<string>();
  private readonly seenForgeCraftActions = new Set<string>();
  private readonly riskyChoicesByEncounter = new Map<string, ReadonlySet<string>>();
  private readonly rewardedRiskEncounters = new Set<string>();
  private readonly acceptedRiskEncounters = new Set<string>();
  private readonly rewardEquipDeadlines = new Map<string, number>();
  private readonly rewardItemsEquippedInWindow = new Set<string>();
  private readonly rewardWindowsObserved = new Set<string>();
  private readonly rewardItemIds = new Set<string>();
  private previousTurn: number | null = null;
  private previousEquippedIds: readonly string[] = [];
  private previousRewardEquippedCount = 0;
  private previousUniqueEffectItemCount = 0;
  private worthlessRewardStreak = 0;
  private previousObservation: PlayerObservation | null = null;

  public record(
    observation: PlayerObservation,
    events: readonly GameEvent[] = [],
  ): void {
    this.rememberObservedItems(observation);
    this.recordEquippedTurns(observation);
    this.recordRewardOffer(observation);
    this.recordEncounterOpportunity(observation);
    this.recordShopObservation(observation);
    this.recordForgeObservation(observation);
    this.recordEvents(observation, events, this.previousObservation);
    this.previousObservation = observation;
  }

  public result(): PlaytestExperienceMetric {
    return {
      ...this.metrics,
      riskyEncountersWithMajorReward: [...this.rewardedRiskEncounters].filter((id) =>
        this.acceptedRiskEncounters.has(id),
      ).length,
    };
  }

  public finish(observation: PlayerObservation): PlaytestExperienceMetric {
    this.observeRewardWindows(observation);
    return this.result();
  }

  private rememberObservedItems(observation: PlayerObservation): void {
    const ownedItems = [
      observation.player.equippedWeapon,
      observation.player.equippedArmor,
      ...observation.player.inventory,
    ].filter((item): item is ItemInstance => item !== null);
    const visibleItems = [
      ...observation.itemsHere,
      ...observation.visibleGroundItems.map((ground) => ground.item),
      ...(observation.pendingBossReward?.choices ?? []),
      ...(observation.shopHere?.stock.map((stock) => stock.item) ?? []),
      ...(observation.visibleShop?.stock.map((stock) => stock.item) ?? []),
    ];
    for (const item of [...ownedItems, ...visibleItems]) {
      this.knownItems.set(item.id, item);
    }
    for (const item of ownedItems) {
      if (item.rarity === 'unique') this.acquiredUniqueDefs.add(item.defId);
    }
  }

  private recordEquippedTurns(observation: PlayerObservation): void {
    const previousTurn = this.previousTurn;
    const elapsedTurns =
      previousTurn === null ? 0 : Math.max(0, observation.turn - previousTurn);
    if (previousTurn !== null) {
      this.metrics.equippedItemTurns += elapsedTurns * this.previousEquippedIds.length;
      this.metrics.uniqueEffectItemTurns +=
        elapsedTurns * this.previousUniqueEffectItemCount;
    }
    this.previousTurn = observation.turn;
    this.previousEquippedIds = [
      observation.player.equippedWeapon?.id,
      observation.player.equippedArmor?.id,
    ].filter((id): id is string => id !== undefined);
    const equippedIds = new Set(this.previousEquippedIds);
    this.metrics.rewardItemEquippedTurns += elapsedTurns * this.previousRewardEquippedCount;
    for (const [itemId, deadline] of this.rewardEquipDeadlines) {
      if (
        equippedIds.has(itemId) &&
        observation.turn <= deadline &&
        !this.rewardItemsEquippedInWindow.has(itemId)
      ) {
        this.rewardItemsEquippedInWindow.add(itemId);
        this.metrics.rewardItemsEquippedWithin10Turns += 1;
      }
    }
    this.observeRewardWindows(observation);
    this.previousRewardEquippedCount = this.previousEquippedIds.filter((id) =>
      this.rewardItemIds.has(id),
    ).length;
    this.previousUniqueEffectItemCount = [
      observation.player.equippedWeapon,
      observation.player.equippedArmor,
    ].filter(hasUniqueEquipmentEffect).length;
  }

  private recordRewardOffer(observation: PlayerObservation): void {
    const reward = observation.pendingBossReward;
    if (!reward) return;
    const offerKey = `${reward.bossId}:${reward.choices.map((item) => item.id).sort().join('|')}`;
    if (this.seenRewardOffers.has(offerKey)) return;
    this.seenRewardOffers.add(offerKey);
    this.metrics.majorRewardOffers += 1;

    const ownedDefs = new Set(
      [
        observation.player.equippedWeapon,
        observation.player.equippedArmor,
        ...observation.player.inventory,
      ]
        .filter((item): item is ItemInstance => item !== null)
        .map((item) => item.defId),
    );
    const ownedItems = [
      observation.player.equippedWeapon,
      observation.player.equippedArmor,
      ...observation.player.inventory,
    ].filter((item): item is ItemInstance => item !== null);
    const ownedSignatures = new Set(ownedItems.map(itemPerformanceSignature));
    const worthwhile = reward.choices.filter((item) =>
      majorRewardCandidateHasValue(item, observation, ownedSignatures),
    ).length;
    this.metrics.majorRewardCandidates += reward.choices.length;
    this.metrics.worthwhileMajorRewardCandidates += worthwhile;
    if (worthwhile > 0) {
      this.metrics.worthwhileMajorRewardOffers += 1;
      this.worthlessRewardStreak = 0;
    } else {
      this.metrics.worthlessMajorRewardOffers += 1;
      this.worthlessRewardStreak += 1;
      this.metrics.longestWorthlessRewardStreak = Math.max(
        this.metrics.longestWorthlessRewardStreak,
        this.worthlessRewardStreak,
      );
    }
    for (const item of reward.choices) {
      const signature = itemPerformanceSignature(item);
      if (this.seenPerformanceSignatures.has(signature)) {
        this.metrics.repeatedPerformanceSignatureCandidates += 1;
      }
      if (ownedSignatures.has(signature)) {
        this.metrics.ownedPerformanceSignatureCandidates += 1;
      }
      this.seenPerformanceSignatures.add(signature);
    }
    if (this.riskyChoicesByEncounter.has(reward.bossId)) {
      this.rewardedRiskEncounters.add(reward.bossId);
    }
    for (const item of reward.choices) {
      if (item.rarity !== 'unique') continue;
      this.metrics.uniqueRewardCandidates += 1;
      if (this.presentedUniqueDefs.has(item.defId)) {
        this.metrics.repeatedUniqueRewardCandidates += 1;
      }
      if (ownedDefs.has(item.defId)) {
        this.metrics.ownedUniqueRewardCandidates += 1;
      }
      if (this.acquiredUniqueDefs.has(item.defId)) {
        this.metrics.previouslyAcquiredUniqueRewardCandidates += 1;
      }
      this.presentedUniqueDefs.add(item.defId);
    }
  }

  private recordEncounterOpportunity(observation: PlayerObservation): void {
    const encounter = observation.encounterHere;
    if (!encounter || this.seenEncounters.has(encounter.id)) return;
    this.seenEncounters.add(encounter.id);
    const riskyChoiceIds = new Set(
      observation.encounterChoicesHere
        .filter(
          (choice) =>
            choice.id !== 'ignore' &&
            ((choice.hpCost ?? 0) > 0 ||
              Boolean(choice.inflictStatusId) ||
              Boolean(choice.spawnEnemyIds?.length)),
        )
        .map((choice) => choice.id),
    );
    if (riskyChoiceIds.size > 0) {
      this.metrics.riskyEncounterOpportunities += 1;
      this.riskyChoicesByEncounter.set(encounter.id, riskyChoiceIds);
    }
  }

  private recordShopObservation(observation: PlayerObservation): void {
    const shop = observation.shopHere ?? observation.visibleShop;
    if (!shop) return;
    const shopKey = `${observation.currentNodeId ?? 'linear'}:${observation.currentFloor}:${shop.id}`;
    if (observation.shopHere && !this.seenShops.has(shopKey)) {
      this.seenShops.add(shopKey);
      this.metrics.shopsVisited += 1;
    }
    for (const stock of shop.stock) {
      if (
        stock.sold ||
        (stock.item.kind !== 'weapon' && stock.item.kind !== 'armor')
      ) {
        continue;
      }
      const offerKey = `${shopKey}:${stock.item.id}`;
      if (this.seenShopEquipment.has(offerKey)) continue;
      this.seenShopEquipment.add(offerKey);
      this.metrics.shopEquipmentOffers += 1;
    }
  }

  private recordForgeObservation(observation: PlayerObservation): void {
    const forge = observation.visibleForge;
    const forgeKey = forge
      ? `${observation.currentNodeId ?? 'linear'}:${observation.currentFloor}:${forge.id}`
      : undefined;
    if (forgeKey && !this.seenForgeLocations.has(forgeKey)) {
      this.seenForgeLocations.add(forgeKey);
      this.metrics.forgeLocationsSeen += 1;
    }
    if (forgeKey && observation.forgeHere && !this.visitedForgeLocations.has(forgeKey)) {
      this.visitedForgeLocations.add(forgeKey);
      this.metrics.forgeLocationsVisited += 1;
    }
    for (const entry of observation.legalActions) {
      if (entry.action.type !== 'craft_forge_item') continue;
      const opportunityKey = `${forgeKey ?? 'unknown'}:${entry.action.tier}:${entry.action.itemId}`;
      if (this.seenForgeCraftActions.has(opportunityKey)) continue;
      this.seenForgeCraftActions.add(opportunityKey);
      this.metrics.forgeCraftOpportunities += 1;
    }
  }

  private recordEvents(
    observation: PlayerObservation,
    events: readonly GameEvent[],
    previousObservation: PlayerObservation | null,
  ): void {
    const uniqueItems = [
      observation.player.equippedWeapon,
      observation.player.equippedArmor,
    ].filter((item): item is ItemInstance => hasUniqueEquipmentEffect(item));
    const uniqueHitStatuses = new Set(
      uniqueItems
        .map((item) => item.onHitStatusId)
        .filter((id): id is string => id !== undefined),
    );
    const attackedTargetIds = new Set(
      events.flatMap((event) =>
        event.type === 'attacked' && event.attackerId === observation.player.id
          ? [event.targetId]
          : [],
      ),
    );
    for (const event of events) {
      switch (event.type) {
        case 'item_picked_up':
          if (this.isEquipment(event.itemId)) {
            this.metrics.equipmentPickedUp += 1;
            this.recordEquipmentAcquisition(event.itemId);
          }
          break;
        case 'boss_reward_claimed':
          if (this.isEquipment(event.itemId)) {
            this.metrics.equipmentRewarded += 1;
            this.recordEquipmentAcquisition(event.itemId);
            this.rewardItemIds.add(event.itemId);
            this.rewardEquipDeadlines.set(event.itemId, observation.turn + 10);
          }
          break;
        case 'item_bought':
          this.metrics.shopPurchases += 1;
          this.metrics.goldSpent += event.price;
          if (this.isEquipment(event.itemId)) {
            this.metrics.equipmentBought += 1;
            this.recordEquipmentAcquisition(event.itemId);
          }
          break;
        case 'item_equipped':
          this.metrics.equipmentEquipped += 1;
          break;
        case 'attacked':
          if (
            event.attackerId === observation.player.id &&
            (hasUniqueEquipmentEffect(observation.player.equippedWeapon) ||
              hasUniqueEquipmentEffect(observation.player.equippedArmor))
          ) {
            this.metrics.uniqueEffectAttackEvents += 1;
          }
          break;
        case 'status_applied':
          if (
            attackedTargetIds.has(event.targetId) &&
            uniqueHitStatuses.has(event.statusId)
          ) {
            this.metrics.uniqueEffectTriggers += 1;
          }
          break;
        case 'item_dropped':
          this.metrics.inventoryCleanupActions += 1;
          break;
        case 'item_sold':
          this.metrics.inventoryCleanupActions += 1;
          this.metrics.goldEarned += event.price;
          break;
        case 'item_salvaged':
          this.metrics.salvagedItems += 1;
          this.metrics.shardsEarned += event.amount;
          this.metrics.inventoryCleanupActions += 1;
          break;
        case 'boss_reward_converted':
          this.metrics.rewardShardConversions += 1;
          this.metrics.shardsEarned += event.amount;
          break;
        case 'forge_item_crafted':
          this.metrics.forgeCrafts += 1;
          this.metrics.shardsSpent += event.cost;
          break;
        case 'actor_died':
          if (
            event.byActorId === observation.player.id &&
            previousObservation &&
            uniqueItems.some(
              (item) =>
                ((item.onKillHealHp ?? 0) > 0 &&
                  previousObservation.player.hp < previousObservation.player.maxHp &&
                  observation.player.hp > previousObservation.player.hp) ||
                ((item.onKillGainMana ?? 0) > 0 &&
                  previousObservation.player.mana < previousObservation.player.maxMana &&
                  observation.player.mana > previousObservation.player.mana),
            )
          ) {
            this.metrics.uniqueEffectTriggers += 1;
          }
          break;
        case 'gold_gained':
          this.metrics.goldEarned += event.amount;
          break;
        case 'encounter_resolved':
          if (this.riskyChoicesByEncounter.get(event.encounterId)?.has(event.choiceId)) {
            this.metrics.riskyEncounterAccepted += 1;
            this.acceptedRiskEncounters.add(event.encounterId);
          }
          break;
        default:
          break;
      }
    }
  }

  private isEquipment(itemId: string): boolean {
    const item = this.knownItems.get(itemId);
    return item?.kind === 'weapon' || item?.kind === 'armor';
  }

  private recordEquipmentAcquisition(itemId: string): void {
    const item = this.knownItems.get(itemId);
    if (!item || (item.kind !== 'weapon' && item.kind !== 'armor')) return;
    switch (item.rarity) {
      case 'common':
        this.metrics.commonEquipmentAcquired += 1;
        break;
      case 'magic':
        this.metrics.magicEquipmentAcquired += 1;
        break;
      case 'rare':
        this.metrics.rareEquipmentAcquired += 1;
        break;
      case 'unique':
        this.metrics.uniqueEquipmentAcquired += 1;
        this.acquiredUniqueDefs.add(item.defId);
        break;
    }
  }

  private observeRewardWindows(observation: PlayerObservation): void {
    for (const [itemId, deadline] of this.rewardEquipDeadlines) {
      const windowEnded =
        this.rewardItemsEquippedInWindow.has(itemId) || observation.turn >= deadline;
      if (windowEnded && !this.rewardWindowsObserved.has(itemId)) {
        this.rewardWindowsObserved.add(itemId);
        this.metrics.rewardItemsObservedWithin10Turns += 1;
      }
    }
  }
}

const SEVEN_CITADELS_LORDS_BY_NODE: Readonly<Record<string, string>> = {
  sc_bone_2: 'sc_lord_bone',
  sc_steel_2: 'sc_lord_steel',
  sc_storm_2: 'sc_lord_storm',
  sc_viper_2: 'sc_lord_viper',
  sc_flame_2: 'sc_lord_flame',
  sc_wraith_2: 'sc_lord_wraith',
  sc_gold_2: 'sc_lord_gold',
};

function hasUndefeatedCitadelLord(observation: PlayerObservation): boolean {
  if (observation.scenarioId !== 'seven_citadels') return false;
  const lordId = observation.currentNodeId
    ? SEVEN_CITADELS_LORDS_BY_NODE[observation.currentNodeId]
    : undefined;
  return Boolean(
    lordId &&
      !observation.defeatedBossIds.some(
        (id) => id === lordId || id.endsWith(`-${lordId}`),
      ),
  );
}

function hasUnvisitedCitadelLordStage(observation: PlayerObservation): boolean {
  const currentNodeId = observation.currentNodeId;
  if (
    observation.scenarioId !== 'seven_citadels' ||
    !currentNodeId?.endsWith('_1')
  ) {
    return false;
  }
  const lordNodeId = `${currentNodeId.slice(0, -2)}_2`;
  return !observation.visitedNodeIds.includes(lordNodeId);
}

function findUnvisitedCitadelForwardPortal(
  observation: PlayerObservation,
): PlayerObservation['visiblePortals'][number] | null {
  if (observation.scenarioId !== 'seven_citadels' || observation.isHub) {
    return null;
  }
  return (
    observation.visiblePortals.find(
      (portal) =>
        (portal.targetNodeId.endsWith('_2') || portal.targetNodeId === 'sc_demon_throne') &&
        !observation.visitedNodeIds.includes(portal.targetNodeId),
    ) ?? null
  );
}

function findKnownExplorationPath(
  observation: PlayerObservation,
): PlayerObservation['player']['pos'][] | null {
  const start = observation.player.pos;
  const queue: Array<{
    readonly position: PlayerObservation['player']['pos'];
    readonly path: PlayerObservation['player']['pos'][];
  }> = [{ position: start, path: [] }];
  const visited = new Set([`${start.x},${start.y}`]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const touchesUnknown = DIRECTIONS.some((direction) => {
      const next = offsetCoord(current.position, direction);
      return observation.tiles[next.y]?.[next.x] === 'unknown';
    });
    if (
      touchesUnknown &&
      (current.position.x !== start.x || current.position.y !== start.y)
    ) {
      return current.path;
    }

    for (const direction of DIRECTIONS) {
      const next = offsetCoord(current.position, direction);
      if (
        next.x < 0 ||
        next.x >= observation.mapWidth ||
        next.y < 0 ||
        next.y >= observation.mapHeight
      ) {
        continue;
      }
      const key = `${next.x},${next.y}`;
      if (visited.has(key)) continue;
      const tile = observation.tiles[next.y]?.[next.x];
      if (!tile || tile === 'unknown' || tile === 'wall' || isKnownHazardTile(tile)) {
        continue;
      }
      if (observation.visibleEnemies.some((enemy) => enemy.pos.x === next.x && enemy.pos.y === next.y)) {
        continue;
      }
      visited.add(key);
      queue.push({ position: next, path: [...current.path, next] });
    }
  }

  return null;
}

export function chooseActionForPolicy(
  obs: PlayerObservation,
  policy: PolicyName,
  session: {
    act(action: GameAction): { readonly ok: boolean };
    autoExplore(limit: number): { readonly stepsTaken: number };
    rest(limit: number): void;
  },
  options: PolicyOptions = {},
): 'done' | 'auto_explore' | 'rest' | 'acted' {
  if (obs.status !== 'playing') return 'done';

  // 공통: 주요 보상(보스/보물함) 후보가 있으면 직업 적합도 기준으로 선택 (가방 만석 시 소모품 외 하위 장비 1개 버리기)
  if (obs.pendingBossReward) {
    if (
      options.forgePolicy === 'opportunistic' &&
      obs.reforgeEnabled &&
      obs.pendingBossReward.shardAlternative &&
      obs.player.inventory.length < 12
    ) {
      const ownedSignatures = new Set(
        [
          obs.player.equippedWeapon,
          obs.player.equippedArmor,
          ...obs.player.inventory,
        ]
          .filter((item): item is ItemInstance => item !== null)
          .map(itemPerformanceSignature),
      );
      const hasUsefulChoice = obs.pendingBossReward.choices.some((item) =>
        majorRewardCandidateHasValue(item, obs, ownedSignatures),
      );
      if (!hasUsefulChoice) {
        session.act({ type: 'claim_boss_reward_shards' });
        return 'acted';
      }
    }
    if (!obs.unlimitedInventory && obs.player.inventory.length >= 12) {
      const dropCandidate = obs.player.inventory.find((i) => i.kind !== 'consumable') ?? obs.player.inventory[0];
      if (dropCandidate) {
        session.act({ type: 'drop_item', itemId: dropCandidate.id });
        return 'acted';
      }
    }
    const scored = [...obs.pendingBossReward.choices].sort(
      (a, b) => scoreEquipmentUpgrade(b, obs) - scoreEquipmentUpgrade(a, obs),
    );
    const pickReward = scored[0];
    if (pickReward) {
      session.act({ type: 'claim_boss_reward', itemId: pickReward.id });
      return 'acted';
    }
  }

  const hasHealingItem = obs.player.inventory.some(
    (item) => item.kind === 'consumable' && (item.healAmount ?? 0) > 0,
  );
  const shopUpgrade = bestAffordableShopUpgrade(obs);
  const healStock = obs.visibleShop?.stock.find(
    (stock) =>
      !stock.sold &&
      stock.item.kind === 'consumable' &&
      (stock.item.healAmount ?? 0) > 0 &&
      obs.gold >= stock.price,
  );
  if (obs.isHub && !obs.visibleShop && !hasHealingItem) {
    const exploration = session.autoExplore(15);
    if (exploration.stepsTaken > 0) return 'auto_explore';
  }
  const shopPurchase = (!hasHealingItem ? healStock : undefined) ?? shopUpgrade;
  if (
    obs.shopHere &&
    shopPurchase &&
    obs.visibleEnemies.length === 0 &&
    obs.legalActions.some(
      ({ action }) =>
        action.type === 'buy_item' && action.itemId === shopPurchase.item.id,
    )
  ) {
    session.act({ type: 'buy_item', itemId: shopPurchase.item.id });
    return 'acted';
  }

  if (options.forgePolicy === 'opportunistic' && obs.reforgeEnabled) {
    const craftActions = obs.legalActions.flatMap((entry) =>
      entry.action.type === 'craft_forge_item' ? [entry.action] : [],
    );
    const ownedIds = new Set(
      [
        obs.player.equippedWeapon,
        obs.player.equippedArmor,
        ...obs.player.inventory,
      ]
        .filter((item): item is ItemInstance => item !== null)
        .map((item) => item.id),
    );
    const worthwhileCraft = craftActions
      .map((action) => {
        const item = obs.forgeHere?.offers
          .find((offer) => offer.tier === action.tier)
          ?.choices.find((choice) => choice.id === action.itemId);
        if (!item || ownedIds.has(item.id)) return null;
        return { action, score: scoreEquipmentUpgrade(item, obs) };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null && entry.score > 0)
      .sort((left, right) => right.score - left.score)[0];
    if (worthwhileCraft) {
      session.act(worthwhileCraft.action);
      return 'acted';
    }

    if (obs.player.inventory.length >= 10 && (obs.reforgeShards ?? 0) < 5) {
      const salvage = obs.player.inventory.find(
        (item) =>
          item.kind !== 'consumable' &&
          item.rarity !== 'unique' &&
          scoreEquipmentUpgrade(item, obs) <= 0,
      );
      if (salvage) {
        session.act({ type: 'salvage_item', itemId: salvage.id });
        return 'acted';
      }
    }
  }
  if (
    obs.visibleShop &&
    !obs.shopHere &&
    !hasHealingItem &&
    healStock &&
    obs.visibleEnemies.length === 0 &&
    (obs.unlimitedInventory ||
      obs.player.inventory.length < MAX_INVENTORY_SIZE)
  ) {
    const path = findKnownPath(obs, obs.visibleShop.pos);
    const next = path?.[0];
    if (next) {
      const dir = directionBetween(obs.player.pos, next);
      if (dir) {
        session.act({ type: 'move', dir });
        return 'acted';
      }
    }
  }
  if (
    options.forgePolicy === 'opportunistic' &&
    obs.visibleForge &&
    !obs.forgeHere &&
    obs.visibleEnemies.length === 0 &&
    (obs.reforgeShards ?? 0) >= 5
  ) {
    const forgeKey = `${obs.currentNodeId ?? 'linear'}:${obs.currentFloor}:${obs.visibleForge.id}`;
    if (!options.visitedForges?.has(forgeKey)) {
      const next = findKnownPath(obs, obs.visibleForge.pos)?.[0];
      const dir = next && directionBetween(obs.player.pos, next);
      if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
    }
  }

  // 공통: 조우 타일 위면 정책에 따라 선택 (aggressive는 위험 감수, 그 외는 안전 선택 우선)
  if (obs.encounterHere && obs.encounterChoicesHere.length > 0) {
    const safeChoice = obs.encounterChoicesHere.find(
      (c) => c.id !== 'ignore' && c.hpCost === 0 && !c.inflictStatusId && !c.spawnEnemyIds?.length,
    );
    const riskyChoice = obs.encounterChoicesHere.find((c) => c.id !== 'ignore');
    const ignoreChoice = obs.encounterChoicesHere.find((c) => c.id === 'ignore');
    const chosen =
      policy === 'aggressive'
        ? (riskyChoice ?? obs.encounterChoicesHere[0]!)
        : (safeChoice ?? ignoreChoice ?? obs.encounterChoicesHere[0]!);
    session.act({ type: 'interact', choiceId: chosen.id });
    return 'acted';
  }

  // 공통: 유물 위면 즉시 회수, 가방 여유가 있을 때만 아이템 줍기
  if (
    obs.relicHere ||
    (obs.itemsHere.length > 0 &&
      (obs.unlimitedInventory || obs.player.inventory.length < 12))
  ) {
    session.act({ type: 'pickup' });
    return 'acted';
  }

  // 공통: 목표 달성 후 탈출 계단이면 탈출 (관문 봉인 시 제외)
  if (
    obs.onStairs === 'exit' &&
    !obs.gateSealed &&
    (!obs.relicRequired || obs.relicCollected)
  ) {
    session.act({ type: 'descend' });
    return 'acted';
  }

  // 예고 공격 범위 내에 서 있으면 안전 타일로 회피 (aggressive 제외 시 우선 회피)
  if (policy !== 'aggressive' && obs.visibleTelegraphs.length > 0) {
    const inDanger = obs.visibleTelegraphs.some(
      (t) => chebyshevDistance(obs.player.pos, t.targetPos) <= t.radius,
    );
    if (inDanger) {
      for (const dir of DIRECTIONS) {
        const dest = offsetCoord(obs.player.pos, dir);
        const tile = obs.tiles[dest.y]?.[dest.x];
        if (!tile || tile === 'unknown' || tile === 'wall') continue;
        if (obs.visibleEnemies.some((e) => e.pos.x === dest.x && e.pos.y === dest.y)) {
          continue;
        }
        const safe = !obs.visibleTelegraphs.some(
          (t) => chebyshevDistance(dest, t.targetPos) <= t.radius,
        );
        if (safe) {
          const res = session.act({ type: 'move', dir });
          if (res.ok) return 'acted';
        }
      }
    }
  }

  // 방어적 정책: 적 없을 때 체력이 70% 미만이면 휴식
  if (
    policy === 'defensive' &&
    obs.visibleEnemies.length === 0 &&
    obs.player.hp < obs.player.maxHp * 0.7
  ) {
    session.rest(10);
    return 'rest';
  }

  // 체력 35% 이하이고 물약이 있으면 사용 (resource_conserving은 25% 이하일 때만)
  const hpThreshold = policy === 'resource_conserving' ? 0.25 : 0.4;
  if (obs.player.hp <= obs.player.maxHp * hpThreshold) {
    const potion = obs.player.inventory.find((i) => i.kind === 'consumable');
    if (potion) {
      session.act({ type: 'use_item', itemId: potion.id });
      return 'acted';
    }
  }

  // 대기 중인 레벨업 스킬 학습 선택 (0턴)
  if (obs.pendingSkillChoices.length > 0) {
    const firstChoice = obs.pendingSkillChoices[0]?.choices[0];
    if (firstChoice) {
      session.act({ type: 'learn_skill', skillId: firstChoice.id });
    }
  }

  // 대기 중인 보스 고유 보상 수령 (0턴)
  if (obs.pendingBossReward && obs.pendingBossReward.choices.length > 0) {
    const bestReward = [...obs.pendingBossReward.choices].sort(
      (a, b) => scoreEquipmentUpgrade(b, obs) - scoreEquipmentUpgrade(a, obs),
    )[0]!;
    session.act({
      type: 'claim_boss_reward',
      itemId: bestReward.id,
    });
  }

  // 가방에 현재 장착 장비보다 더 좋은 장비가 있으면 장착
  const gear = obs.player.inventory.find(
    (i) =>
      (i.kind === 'weapon' || i.kind === 'armor') &&
      scoreEquipmentUpgrade(i, obs) > 0,
  );
  if (gear) {
    session.act({ type: 'equip_item', itemId: gear.id });
    return 'acted';
  }

  // 시야 내 적 처리
  if (obs.visibleEnemies.length > 0) {
    const nearest = [...obs.visibleEnemies].sort(
      (a, b) =>
        chebyshevDistance(obs.player.pos, a.pos) -
        chebyshevDistance(obs.player.pos, b.pos),
    )[0]!;
    const dist = chebyshevDistance(obs.player.pos, nearest.pos);

    // 공격/방어 정책별 스킬 사용 (광역기 다중 적중 우선)
    if (policy !== 'resource_conserving') {
      const mapStub = {
        width: obs.mapWidth,
        height: obs.mapHeight,
        tiles: obs.tiles.map((row) => row.map((t) => (t === 'unknown' ? 'wall' : t))),
        startPos: obs.player.pos,
      };
      const usableSkills = obs.skills.filter((s) => s.usableNow);
      let bestSkill: { skill: (typeof obs.skills)[number]; hits: number } | null = null;
      for (const sk of usableSkills) {
        if (sk.target === 'self' && !sk.aoe) {
          if (policy === 'defensive') {
            bestSkill = { skill: sk, hits: 1 };
            break;
          }
          continue;
        }
        const area = resolveSkillAreaAndTargets({
          map: mapStub,
          playerPos: obs.player.pos,
          skill: { target: sk.target, range: sk.range, requiresLos: true, aoe: sk.aoe },
          targetPos: sk.target === 'self' ? undefined : nearest.pos,
          enemies: obs.visibleEnemies,
        });
        const hits = area.targetEnemies.length;
        if (hits > 0 && (sk.target === 'self' || dist <= sk.range)) {
          if (!bestSkill || hits > bestSkill.hits) {
            bestSkill = { skill: sk, hits };
          }
        }
      }
      if (bestSkill) {
        const res = session.act(
          bestSkill.skill.target === 'self'
            ? { type: 'use_skill', skillId: bestSkill.skill.id }
            : {
                type: 'use_skill',
                skillId: bestSkill.skill.id,
                target: nearest.pos,
              },
        );
        if (res.ok) return 'acted';
      }
    }

    // 원거리 활 장착 시 유효한 사격 대상이 있으면 0 STA 사격 우선
    if (obs.canShoot) {
      const shootAction = obs.legalActions.find((a) => a.action.type === 'shoot');
      if (shootAction) {
        const res = session.act(shootAction.action);
        if (res.ok) return 'acted';
      }
    }

    if (dist === 1) {
      const dir = directionBetween(obs.player.pos, nearest.pos);
      if (dir) {
        session.act({ type: 'move', dir });
        return 'acted';
      }
    }

    if (policy === 'exploration_focused' && obs.onStairs === 'down' && !obs.portalHere && !obs.gateSealed) {
      session.act({ type: 'descend' });
      return 'acted';
    }

    const path = findKnownPath(obs, nearest.pos);
    const next = path?.[0];
    if (next) {
      const dir = directionBetween(obs.player.pos, next);
      if (dir) {
        session.act({ type: 'move', dir });
        return 'acted';
      }
    }

    // 적이 시야에 있어도 아직 드러나지 않은 복도가 유일한 접근로일 수 있다.
    const frontier = findKnownExplorationPath(obs)?.[0];
    if (frontier) {
      const dir = directionBetween(obs.player.pos, frontier);
      if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
    }
  }

  // 3층이고 유물이 보이면 유물로 이동
  if (obs.visibleRelicPos) {
    const path = findKnownPath(obs, obs.visibleRelicPos);
    const next = path?.[0];
    if (next) {
      const dir = directionBetween(obs.player.pos, next);
      if (dir) {
        session.act({ type: 'move', dir });
        return 'acted';
      }
    }
  }

  // 거점(Hub)에서는 인장 4개 이상이면 마왕의 성으로, 아니면 미방문 성채 포탈 선택
  const firstRoute =
    obs.visitedNodeIds.length === 1 ? options.firstRouteNodeId : undefined;
  const firstPortal = firstRoute
    ? obs.visiblePortals.find((portal) => portal.targetNodeId === firstRoute)
    : undefined;
  if (firstRoute) {
    if (firstPortal && !obs.gateSealed) {
      if (obs.isHub || obs.portalHere?.id === firstPortal.id) {
        const travel = session.act({
          type: 'travel_portal',
          portalId: firstPortal.id,
          confirmOneWay: firstPortal.bidirectional ? undefined : true,
        });
        if (travel.ok) return 'acted';
      }
      const next = findKnownPath(obs, firstPortal.pos)?.[0];
      const dir = next && directionBetween(obs.player.pos, next);
      if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
    }
    // 평가 경로의 반대편 출구를 먼저 발견해도 같은 시작 분기를 유지한다.
    if (session.autoExplore(15).stepsTaken > 0) return 'auto_explore';
    const frontier = findKnownExplorationPath(obs)?.[0];
    const dir = frontier && directionBetween(obs.player.pos, frontier);
    if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
    session.act({ type: 'wait' });
    return 'acted';
  }

  if (obs.isHub && obs.visiblePortals.length > 0) {
    const unlocked = obs.visiblePortals.filter(
      (p) =>
        p.requiredSealCount === undefined ||
        obs.collectedSeals.length >= p.requiredSealCount,
    );
    const demonPortal = unlocked.find((p) => p.targetNodeId === 'sc_demon_gate');
    const unvisited = unlocked.find(
      (p) => !obs.visitedNodeIds.includes(p.targetNodeId),
    );
    const chosenPortal = demonPortal ?? unvisited ?? unlocked[0];
    if (chosenPortal) {
      session.act({
        type: 'travel_portal',
        portalId: chosenPortal.id,
        confirmOneWay: chosenPortal.bidirectional ? undefined : true,
      });
      return 'acted';
    }
  }

  if (
    obs.scenarioId === 'seven_citadels' &&
    obs.currentNodeId !== null &&
    obs.currentNodeId in SEVEN_CITADELS_LORDS_BY_NODE &&
    !hasUndefeatedCitadelLord(obs) &&
    !findUnvisitedCitadelForwardPortal(obs)
  ) {
    const hubPortal = obs.visiblePortals.find(
      (portal) => portal.targetNodeId === 'sc_hub',
    );
    if (hubPortal && obs.portalHere?.id !== hubPortal.id) {
      const path = findKnownPath(obs, hubPortal.pos);
      const next = path?.[0];
      if (next) {
        const dir = directionBetween(obs.player.pos, next);
        if (dir) {
          session.act({ type: 'move', dir });
          return 'acted';
        }
      }
    }
  }

  // 성채와 마왕성 외성에서는 알려진 다음 구역을 먼저 탐색한다.
  const lordPortal = findUnvisitedCitadelForwardPortal(obs);
  if (lordPortal) {
    if (obs.portalHere?.id === lordPortal.id) {
      session.act({
        type: 'travel_portal',
        portalId: lordPortal.id,
        confirmOneWay: lordPortal.bidirectional ? undefined : true,
      });
      return 'acted';
    }
    const path = findKnownPath(obs, lordPortal.pos);
    const next = path?.[0];
    if (next) {
      const dir = directionBetween(obs.player.pos, next);
      if (dir) {
        session.act({ type: 'move', dir });
        return 'acted';
      }
    }
  }

  // 포탈 위이고 관문 미봉인 시 이동 (방금 도착한 귀환 포탈로 즉시 되돌아가지 않도록 미방문 목적지 우선)
  if (obs.portalHere && !obs.gateSealed) {
    const p = obs.portalHere;
    const sealOk =
      p.requiredSealCount === undefined ||
      obs.collectedSeals.length >= p.requiredSealCount;
    const isUnvisitedForward = !obs.visitedNodeIds.includes(p.targetNodeId);
    const hasUnexploredTiles = obs.tiles.some((row) =>
      row.some((t) => t === 'unknown'),
    );
    const shouldReturn =
      !isUnvisitedForward &&
      p.targetNodeId.includes('hub') &&
      (obs.scenarioId !== 'seven_citadels' ||
        (obs.currentNodeId !== null && obs.currentNodeId in SEVEN_CITADELS_LORDS_BY_NODE)) &&
      !hasUndefeatedCitadelLord(obs) &&
      !lordPortal &&
      !obs.visibleBoss &&
      obs.visibleEnemies.length === 0 &&
      (!hasUnexploredTiles || obs.collectedSeals.length > 0);
    if (sealOk && (isUnvisitedForward || shouldReturn)) {
      session.act({
        type: 'travel_portal',
        portalId: p.id,
        confirmOneWay: p.bidirectional ? undefined : true,
      });
      return 'acted';
    }
    if (
      obs.scenarioId === 'seven_citadels' &&
      (hasUndefeatedCitadelLord(obs) ||
        hasUnvisitedCitadelLordStage(obs) ||
        obs.currentNodeId === 'sc_demon_gate')
    ) {
      const path = findKnownExplorationPath(obs);
      const next = path?.[0];
      if (next) {
        const dir = directionBetween(obs.player.pos, next);
        if (dir) {
          session.act({ type: 'move', dir });
          return 'acted';
        }
      }
    }
  }

  // 내려가는 계단 위이고 탐색 위주가 아니면 하강 (관문 봉인 시 제외)
  if (
    obs.onStairs === 'down' &&
    !obs.gateSealed &&
    !obs.portalHere
  ) {
    session.act({ type: 'descend' });
    return 'acted';
  }

  // 이미 돌아온 곁길 입구를 일반 하행 계단처럼 다시 밟지 않는다.
  if (obs.scenarioId === 'forgotten_kingdom' && !obs.gateSealed) {
    const forward = obs.visiblePortals.find((portal) =>
      !obs.visitedNodeIds.includes(portal.targetNodeId),
    );
    const next = forward && findKnownPath(obs, forward.pos)?.[0];
    const dir = next && directionBetween(obs.player.pos, next);
    if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
  }

  // 알려진 내려가는 계단 찾기 (관문 봉인 시 제외)
  if (!obs.gateSealed) {
    for (let y = 0; y < obs.mapHeight; y += 1) {
      for (let x = 0; x < obs.mapWidth; x += 1) {
        const t = obs.tiles[y]?.[x];
        if (
          t === 'stairs_down' ||
          (t === 'stairs_exit' && (!obs.relicRequired || obs.relicCollected))
        ) {
          if (
            obs.visiblePortals.some((portal) => portal.pos.x === x && portal.pos.y === y)
          ) {
            continue;
          }
          const path = findKnownPath(obs, { x, y });
          const next = path?.[0];
          if (next) {
            const dir = directionBetween(obs.player.pos, next);
            if (dir) {
              session.act({ type: 'move', dir });
              return 'acted';
            }
          }
        }
      }
    }
  }

  const exp = session.autoExplore(15);
  if (exp.stepsTaken > 0) return 'auto_explore';
  // 왕복 곁길은 막다른 구역이다. 탐색을 마쳤으면 알려진 귀환로로 돌아간다.
  if (
    obs.scenarioId === 'forgotten_kingdom' &&
    (obs.currentNodeId === 'fk_sunken_temple' || obs.currentNodeId === 'fk_secret_vault') &&
    obs.visibleEnemies.length === 0
  ) {
    const back = obs.visiblePortals.find(
      (portal) => portal.bidirectional && obs.visitedNodeIds.includes(portal.targetNodeId),
    );
    if (back && obs.portalHere?.id === back.id) {
      if (session.act({ type: 'travel_portal', portalId: back.id }).ok) return 'acted';
    } else if (back) {
      const next = findKnownPath(obs, back.pos)?.[0];
      const dir = next && directionBetween(obs.player.pos, next);
      if (dir && session.act({ type: 'move', dir }).ok) return 'acted';
    }
  }
  session.act({ type: 'wait' });
  return 'acted';
}

/** 단일 시드, 직업, 정책으로 헤드리스 플레이테스트를 실행합니다. 정책은 PlayerObservation으로만 결정합니다. */
export function simulateRun(
  seed: string,
  classId: string,
  policy: PolicyName,
  maxSteps = 300,
  scenarioId = 'crypt_relic',
  contentPack?: ContentPack,
  options: PlaytestRunOptions = {},
): RunMetric {
  const content = contentPack ?? getNodeContentPack();
  const session = new GameSession(
    seed,
    content,
    undefined,
    scenarioId,
    classId,
    undefined,
    false,
    options.majorRewardRepeatWeighting ?? 'normal',
  );
  const experience = new PlaytestExperienceRecorder();
  const visitedForges = new Set<string>();
  const policyOptions = { ...options, visitedForges };
  let eventCursor = 0;
  let maxFloorReached = 1;
  let observation = session.observe();
  const runStartEvents = session.getEvents(eventCursor);
  experience.record(observation, runStartEvents.events);
  eventCursor = runStartEvents.nextCursor;

  for (let step = 0; step < maxSteps; step += 1) {
    maxFloorReached = Math.max(maxFloorReached, observation.currentFloor);
    if (observation.forgeHere) {
      visitedForges.add(
        `${observation.currentNodeId ?? 'linear'}:${observation.currentFloor}:${observation.forgeHere.id}`,
      );
    }
    const res = chooseActionForPolicy(observation, policy, session, policyOptions);
    const actionEvents = session.getEvents(eventCursor);
    observation = session.observe();
    experience.record(observation, actionEvents.events);
    eventCursor = actionEvents.nextCursor;
    maxFloorReached = Math.max(maxFloorReached, observation.currentFloor);
    if (res === 'done' || observation.status !== 'playing') break;
  }

  const finalObs = observation;
  return {
    seed,
    classId,
    policy,
    status: finalObs.status,
    turns: finalObs.turn,
    maxFloorReached,
    relicCollected: finalObs.relicCollected,
    level: finalObs.player.level,
    gold: finalObs.gold,
    reforgeShards: finalObs.reforgeShards ?? 0,
    visitedNodeIds: finalObs.visitedNodeIds,
    collectedSealCount: finalObs.collectedSeals.length,
    experience: experience.finish(finalObs),
    deathCauseText:
      finalObs.status === 'defeat'
        ? formatDeathCause(finalObs.deathCause)
        : undefined,
  };
}

function sumExperienceMetrics(
  runs: readonly RunMetric[],
): PlaytestExperienceMetric {
  return runs.reduce(
    (acc, run) => {
      for (const key of Object.keys(acc) as (keyof PlaytestExperienceMetric)[]) {
        if (key === 'longestWorthlessRewardStreak') {
          acc[key] = Math.max(acc[key], run.experience[key]);
        } else {
          acc[key] += run.experience[key];
        }
      }
      return acc;
    },
    {
      majorRewardOffers: 0,
      majorRewardCandidates: 0,
      worthwhileMajorRewardOffers: 0,
      worthwhileMajorRewardCandidates: 0,
      worthlessMajorRewardOffers: 0,
      longestWorthlessRewardStreak: 0,
      repeatedPerformanceSignatureCandidates: 0,
      ownedPerformanceSignatureCandidates: 0,
      uniqueRewardCandidates: 0,
      repeatedUniqueRewardCandidates: 0,
      ownedUniqueRewardCandidates: 0,
      previouslyAcquiredUniqueRewardCandidates: 0,
      equipmentPickedUp: 0,
      equipmentRewarded: 0,
      rewardItemsEquippedWithin10Turns: 0,
      rewardItemsObservedWithin10Turns: 0,
      rewardItemEquippedTurns: 0,
      equipmentBought: 0,
      equipmentEquipped: 0,
      equippedItemTurns: 0,
      uniqueEffectItemTurns: 0,
      uniqueEffectAttackEvents: 0,
      uniqueEffectTriggers: 0,
      commonEquipmentAcquired: 0,
      magicEquipmentAcquired: 0,
      rareEquipmentAcquired: 0,
      uniqueEquipmentAcquired: 0,
      riskyEncounterOpportunities: 0,
      riskyEncounterAccepted: 0,
      riskyEncountersWithMajorReward: 0,
      shopsVisited: 0,
      shopEquipmentOffers: 0,
      shopPurchases: 0,
      inventoryCleanupActions: 0,
      shardsEarned: 0,
      shardsSpent: 0,
      rewardShardConversions: 0,
      salvagedItems: 0,
      forgeCrafts: 0,
      forgeLocationsSeen: 0,
      forgeLocationsVisited: 0,
      forgeCraftOpportunities: 0,
      goldSpent: 0,
      goldEarned: 0,
    },
  );
}

function runBatchCli(): void {
  const args = process.argv.slice(2);
  let scenarioId = 'crypt_relic';
  let seedCount = 5;
  let prefix = 'bal';
  let maxSteps = 300;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--scenario' && args[i + 1]) {
      scenarioId = args[i + 1]!;
      i += 1;
    } else if (arg === '--seeds' && args[i + 1]) {
      seedCount = Math.max(1, Number(args[i + 1]) || 5);
      i += 1;
    } else if (arg === '--prefix' && args[i + 1]) {
      prefix = args[i + 1]!;
      i += 1;
    } else if (arg === '--max-steps' && args[i + 1]) {
      maxSteps = Math.max(50, Number(args[i + 1]) || 300);
      i += 1;
    }
  }

  const seeds = Array.from({ length: seedCount }, (_, i) => `${prefix}-${i + 1}`);
  const policies: PolicyName[] = [
    'aggressive',
    'defensive',
    'resource_conserving',
    'exploration_focused',
  ];
  const classes = ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin'];
  const allResults: RunMetric[] = [];

  process.stdout.write(
    `[굴마실 헤드리스 정책 시뮬레이션] scenario=${scenarioId} | seeds=${seedCount} (${prefix}-1..${seedCount}) | maxSteps=${maxSteps}\n`,
  );
  for (const cls of classes) {
    for (const pol of policies) {
      const results = seeds.map((s) =>
        simulateRun(s, cls, pol, maxSteps, scenarioId),
      );
      allResults.push(...results);
      const wins = results.filter((r) => r.status === 'victory').length;
      const defeats = results.filter((r) => r.status === 'defeat').length;
      const timeouts = results.filter((r) => r.status === 'playing').length;
      const avgTurns = Math.round(
        results.reduce((acc, r) => acc + r.turns, 0) / results.length,
      );
      const avgFloor = (
        results.reduce((acc, r) => acc + r.maxFloorReached, 0) / results.length
      ).toFixed(1);
      const avgLv = (
        results.reduce((acc, r) => acc + r.level, 0) / results.length
      ).toFixed(1);
      const avgGold = Math.round(
        results.reduce((acc, r) => acc + r.gold, 0) / results.length,
      );
      const experience = sumExperienceMetrics(results);
      const uniqueVisitedNodes = new Set(results.flatMap((r) => r.visitedNodeIds)).size;
      const maxCollectedSeals = Math.max(...results.map((r) => r.collectedSealCount));
      process.stdout.write(
        `- 직업=${cls.padEnd(10)} | 정책=${pol.padEnd(20)} | 승=${wins} 패=${defeats} 제한=${timeouts} | 평균턴=${avgTurns} | 평균층=${avgFloor} | Lv=${avgLv} | 골드=${avgGold}G\n`,
      );
      process.stdout.write(
        `  경험: 보상=${experience.majorRewardOffers} 고유반복=${experience.repeatedUniqueRewardCandidates}/${experience.uniqueRewardCandidates} 소유중복=${experience.ownedUniqueRewardCandidates} 기획득중복=${experience.previouslyAcquiredUniqueRewardCandidates} 장비(줍기/보상/구매/장착)=${experience.equipmentPickedUp}/${experience.equipmentRewarded}/${experience.equipmentBought}/${experience.equipmentEquipped} 희귀도(C/M/R/U)=${experience.commonEquipmentAcquired}/${experience.magicEquipmentAcquired}/${experience.rareEquipmentAcquired}/${experience.uniqueEquipmentAcquired} 장착아이템턴=${experience.equippedItemTurns} 고유효과턴/공격=${experience.uniqueEffectItemTurns}/${experience.uniqueEffectAttackEvents} 위험선택=${experience.riskyEncounterAccepted}/${experience.riskyEncounterOpportunities} 상점=${experience.shopsVisited} 장비진열=${experience.shopEquipmentOffers} 구매=${experience.shopPurchases} 정리=${experience.inventoryCleanupActions} 방문노드=${uniqueVisitedNodes} 인장최대=${maxCollectedSeals}\n`,
      );
    }
  }
  const totalExperience = sumExperienceMetrics(allResults);
  const totalWins = allResults.filter((run) => run.status === 'victory').length;
  const totalDefeats = allResults.filter((run) => run.status === 'defeat').length;
  const totalLimited = allResults.filter((run) => run.status === 'playing').length;
  process.stdout.write(
    `[실행 결과 총계] 승=${totalWins}/${allResults.length} 패=${totalDefeats}/${allResults.length} 제한=${totalLimited}/${allResults.length}\n`,
  );
  process.stdout.write(
    `[경험 지표 총계] 보상=${totalExperience.majorRewardOffers} 고유반복=${totalExperience.repeatedUniqueRewardCandidates}/${totalExperience.uniqueRewardCandidates} 소유중복=${totalExperience.ownedUniqueRewardCandidates} 기획득중복=${totalExperience.previouslyAcquiredUniqueRewardCandidates} 장비획득(C/M/R/U)=${totalExperience.commonEquipmentAcquired}/${totalExperience.magicEquipmentAcquired}/${totalExperience.rareEquipmentAcquired}/${totalExperience.uniqueEquipmentAcquired} 장비(줍기/보상/구매/장착)=${totalExperience.equipmentPickedUp}/${totalExperience.equipmentRewarded}/${totalExperience.equipmentBought}/${totalExperience.equipmentEquipped} 장착아이템턴=${totalExperience.equippedItemTurns} 고유효과턴/공격=${totalExperience.uniqueEffectItemTurns}/${totalExperience.uniqueEffectAttackEvents} 위험선택=${totalExperience.riskyEncounterAccepted}/${totalExperience.riskyEncounterOpportunities} 상점=${totalExperience.shopsVisited} 장비진열=${totalExperience.shopEquipmentOffers} 구매=${totalExperience.shopPurchases} 정리=${totalExperience.inventoryCleanupActions}\n`,
  );
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  process.argv[1]?.endsWith('playtest.ts');

if (isEntryPoint) {
  runBatchCli();
}
