import { GameSession } from '../src/application/session.ts';
import { execFileSync } from 'node:child_process';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  buildContentPack,
  type ContentPack,
  type RawContentFiles,
} from '../src/content/schema.ts';
import {
  createBaseItemInstance,
  createEmptyMajorRewardHistory,
  itemPerformanceSignature,
  selectMajorRewardCandidates,
} from '../src/engine/loot.ts';
import { createRng } from '../src/engine/rng.ts';
import { ENGINE_VERSION } from '../src/engine/index.ts';
import {
  simulateRun,
  type PlaytestExperienceMetric,
  type PolicyName,
  type RunMetric,
} from './playtest.ts';

type Split = 'evaluation' | 'holdout';
type RepeatWeighting = 'normal' | 'uniform';
type ContentVariant = 'current' | 'l0-content';

const L0_CONTENT_REVISION = '2a5e41a';
const CONTENT_FILES = [
  'statuses.yaml',
  'skills.yaml',
  'enemies.yaml',
  'items.yaml',
  'scenarios.yaml',
  'classes.yaml',
] as const;

interface QaRun {
  readonly contentVariant: ContentVariant;
  readonly scenarioId: string;
  readonly split: Split;
  readonly repeatWeighting: RepeatWeighting;
  readonly forgeEnabled: boolean;
  readonly run: RunMetric;
}

interface Quantiles {
  readonly q1: number;
  readonly median: number;
  readonly q3: number;
}

type MutableExperience = {
  -readonly [Key in keyof PlaytestExperienceMetric]: number;
};

const SCENARIOS = ['golden_abyss', 'forgotten_kingdom', 'seven_citadels'] as const;
const CLASSES = ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin'] as const;
const POLICIES: readonly PolicyName[] = [
  'aggressive',
  'defensive',
  'exploration_focused',
];
const REPEAT_WEIGHTINGS: readonly RepeatWeighting[] = ['uniform', 'normal'];
const FIRST_ROUTES: Readonly<Partial<Record<(typeof SCENARIOS)[number], Partial<Record<PolicyName, string>>>>> = {
  forgotten_kingdom: {
    aggressive: 'fk_mine_1',
    defensive: 'fk_crypt_1',
    exploration_focused: 'fk_mine_1',
  },
  seven_citadels: {
    aggressive: 'sc_bone_1',
    defensive: 'sc_steel_1',
    exploration_focused: 'sc_viper_1',
  },
};

function sortedQuantiles(values: readonly number[]): Quantiles {
  if (values.length === 0) return { q1: 0, median: 0, q3: 0 };
  const sorted = [...values].sort((left, right) => left - right);
  const at = (quantile: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * quantile))]!;
  return { q1: at(0.25), median: at(0.5), q3: at(0.75) };
}

function rate(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

function runProgress(scenarioId: string, run: RunMetric): number {
  return scenarioId === 'forgotten_kingdom' || scenarioId === 'seven_citadels'
    ? run.visitedNodeIds.length
    : run.maxFloorReached;
}

function contentWithForge(
  content: ContentPack,
  scenarioId: string,
  enabled: boolean,
): ContentPack {
  if (enabled) return content;
  const scenario = content.scenarios.get(scenarioId);
  if (!scenario) throw new Error(`시나리오를 찾을 수 없습니다: ${scenarioId}`);
  const scenarios = new Map(content.scenarios);
  scenarios.set(scenarioId, { ...scenario, reforgeEnabled: false });
  return { ...content, scenarios };
}

function contentAtRevision(revision: string): ContentPack {
  const files = CONTENT_FILES.map((file) =>
    execFileSync('git', ['show', `${revision}:content/base/${file}`], {
      encoding: 'utf8',
    }),
  );
  const [statusesYaml, skillsYaml, enemiesYaml, itemsYaml, scenariosYaml, classesYaml] =
    files;
  const raw: RawContentFiles = {
    statusesYaml: statusesYaml!,
    skillsYaml: skillsYaml!,
    enemiesYaml: enemiesYaml!,
    itemsYaml: itemsYaml!,
    scenariosYaml: scenariosYaml!,
    classesYaml: classesYaml!,
  };
  return buildContentPack(raw);
}

function fixedOfferFixture(content: ContentPack, sampleCount: number) {
  const seed = 'qa-p-fixed-offer-player';
  const definitions = [
    'ga_storm_longbow',
    'ga_giant_axe',
    'ga_mana_cycle_staff',
    'ga_midas_dagger',
    'ga_sun_staff',
    'ga_immortal_plate',
  ].flatMap((id) => {
    const def = content.items.get(id);
    return def ? [{ itemId: id, rarity: 'unique' as const, minStage: 1, def }] : [];
  });
  const ownedDef = content.items.get('ga_storm_longbow');
  if (!ownedDef || definitions.length < 6) {
    throw new Error('고정 보상 fixture 정의가 불완전합니다.');
  }

  // GameSession의 플레이어는 생성된 캠페인 장비를 그대로 사용하고, fixture 장비만 가방에 추가한다.
  const player = new GameSession(
    seed,
    content,
    undefined,
    'golden_abyss',
    'warrior',
  ).observe().player;
  const repeatedUnique = createBaseItemInstance(ownedDef, 'qa-owned-storm-bow');
  const fixedPlayer = {
    ...player,
    inventory: [...player.inventory, repeatedUnique],
  };
  const signature = itemPerformanceSignature(repeatedUnique);
  const history = {
    ...createEmptyMajorRewardHistory(),
    acquired: [{ defId: repeatedUnique.defId, signature, isUnique: true }],
    presentedSignatures: [signature],
  };
  const options = definitions.map(({ itemId, rarity, minStage }) => ({
    itemId,
    rarity,
    minStage,
  }));
  const selected: Record<RepeatWeighting, number> = { normal: 0, uniform: 0 };
  const candidateCounts: Record<RepeatWeighting, number> = { normal: 0, uniform: 0 };

  for (let index = 0; index < sampleCount; index += 1) {
    for (const repeatWeighting of REPEAT_WEIGHTINGS) {
      const result = selectMajorRewardCandidates({
        rng: createRng(`qa-p-fixed-offer-${index + 1}`),
        content,
        majorRewardOptions: options,
        progressionStage: 20,
        count: 3,
        classId: 'warrior',
        idPrefix: `qa-p-fixed-${index + 1}`,
        player: fixedPlayer,
        rewardHistory: history,
        source: 'boss',
        repeatWeighting,
      });
      const repeatedInChoice = result.choices.filter(
        (item) => item.defId === repeatedUnique.defId,
      ).length;
      selected[repeatWeighting] += repeatedInChoice;
      candidateCounts[repeatWeighting] += result.choices.length;
    }
  }

  return {
    sampleCount,
    fixedPool: options.map((option) => option.itemId),
    ownedRepeatedCandidate: repeatedUnique.defId,
    rngBranches: `qa-p-fixed-offer-1..${sampleCount}`,
    repeatCandidateOccurrences: selected,
    selectedCandidateDenominators: candidateCounts,
    repeatCandidateRate: {
      normal: rate(selected.normal, candidateCounts.normal),
      uniform: rate(selected.uniform, candidateCounts.uniform),
    },
  };
}

function summarizeRuns(runs: readonly QaRun[]) {
  const playtestRuns = runs.map((entry) => entry.run);
  const routeGroups = new Map<string, RunMetric[]>();
  for (const run of playtestRuns) {
    const key = run.visitedNodeIds[1] ?? (run.visitedNodeIds.length === 0 ? '선형' : '시작 노드');
    const route = routeGroups.get(key) ?? [];
    route.push(run);
    routeGroups.set(key, route);
  }
  const experience = playtestRuns.reduce<MutableExperience>(
    (total, run) => {
      for (const key of Object.keys(total) as (keyof PlaytestExperienceMetric)[]) {
        if (key === 'longestWorthlessRewardStreak') {
          total[key] = Math.max(total[key], run.experience[key]);
        } else {
          total[key] += run.experience[key];
        }
      }
      return total;
    },
    emptyExperience(),
  );
  const outcomeCounts = {
    victory: playtestRuns.filter((run) => run.status === 'victory').length,
    defeat: playtestRuns.filter((run) => run.status === 'defeat').length,
    abandoned: playtestRuns.filter((run) => run.status === 'abandoned').length,
    limited: playtestRuns.filter((run) => run.status === 'playing').length,
  };
  const perRunWorthlessRates = playtestRuns.map((run) =>
    rate(run.experience.worthlessMajorRewardOffers, run.experience.majorRewardOffers),
  );
  const perRunSignatureRepeatRates = playtestRuns.map((run) =>
    rate(
      run.experience.repeatedPerformanceSignatureCandidates,
      run.experience.majorRewardCandidates,
    ),
  );
  const perRunEquipRates = playtestRuns.map((run) =>
    rate(
      run.experience.rewardItemsEquippedWithin10Turns,
      run.experience.rewardItemsObservedWithin10Turns,
    ),
  );
  const perRunCleanupRates = playtestRuns.map((run) =>
    rate(run.experience.inventoryCleanupActions * 100, Math.max(1, run.turns)),
  );
  const byClassPolicy = Object.fromEntries(
    CLASSES.flatMap((classId) =>
      POLICIES.map((policy) => {
        const stratum = playtestRuns.filter(
          (run) => run.classId === classId && run.policy === policy,
        );
        return [
          `${classId}/${policy}`,
          {
            runs: stratum.length,
            wins: stratum.filter((run) => run.status === 'victory').length,
            defeats: stratum.filter((run) => run.status === 'defeat').length,
            limited: stratum.filter((run) => run.status === 'playing').length,
            medianDepth: sortedQuantiles(
              stratum.map((run) => runProgress(runs[0]!.scenarioId, run)),
            ).median,
            rewardsWorthless: stratum.reduce(
              (sum, run) => sum + run.experience.worthlessMajorRewardOffers,
              0,
            ),
            rewardOffers: stratum.reduce(
              (sum, run) => sum + run.experience.majorRewardOffers,
              0,
            ),
            repeatedSignatures: stratum.reduce(
              (sum, run) => sum + run.experience.repeatedPerformanceSignatureCandidates,
              0,
            ),
            worthwhileOffers: stratum.reduce(
              (sum, run) => sum + run.experience.worthwhileMajorRewardOffers,
              0,
            ),
            viableCandidates: stratum.reduce(
              (sum, run) => sum + run.experience.worthwhileMajorRewardCandidates,
              0,
            ),
            candidates: stratum.reduce(
              (sum, run) => sum + run.experience.majorRewardCandidates,
              0,
            ),
          },
        ] as const;
      }),
    ),
  );

  return {
    contentVariant: runs[0]?.contentVariant,
    scenarioId: runs[0]?.scenarioId,
    split: runs[0]?.split,
    repeatWeighting: runs[0]?.repeatWeighting,
    forgeEnabled: runs[0]?.forgeEnabled,
    runCount: playtestRuns.length,
    outcomes: outcomeCounts,
    turns: sortedQuantiles(playtestRuns.map((run) => run.turns)),
    depthOrNodeCount: sortedQuantiles(
      playtestRuns.map((run) => runProgress(runs[0]!.scenarioId, run)),
    ),
    level: sortedQuantiles(playtestRuns.map((run) => run.level)),
    endingGold: sortedQuantiles(playtestRuns.map((run) => run.gold)),
    endingShards: sortedQuantiles(playtestRuns.map((run) => run.reforgeShards)),
    rewards: {
      offers: experience.majorRewardOffers,
      candidates: experience.majorRewardCandidates,
      viableCandidates: experience.worthwhileMajorRewardCandidates,
      worthwhileOffers: experience.worthwhileMajorRewardOffers,
      worthlessOffers: experience.worthlessMajorRewardOffers,
      worthlessOfferRate: rate(
        experience.worthlessMajorRewardOffers,
        experience.majorRewardOffers,
      ),
      worthlessOfferRatePerRun: sortedQuantiles(perRunWorthlessRates),
      longestWorthlessStreak: experience.longestWorthlessRewardStreak,
      runsWithStreakOfTwo: playtestRuns.filter((run) =>
        run.experience.longestWorthlessRewardStreak >= 2
      ).length,
      repeatedSignatures: experience.repeatedPerformanceSignatureCandidates,
      ownedSignatures: experience.ownedPerformanceSignatureCandidates,
      signatureRepeatRate: rate(
        experience.repeatedPerformanceSignatureCandidates,
        experience.majorRewardCandidates,
      ),
      signatureRepeatRatePerRun: sortedQuantiles(perRunSignatureRepeatRates),
      repeatedUnique: experience.repeatedUniqueRewardCandidates,
      acquiredUniqueRepeated: experience.previouslyAcquiredUniqueRewardCandidates,
      uniqueCandidates: experience.uniqueRewardCandidates,
      uniqueRepeatRate: rate(
        experience.repeatedUniqueRewardCandidates,
        experience.uniqueRewardCandidates,
      ),
      equipmentAcquiredByRarity: {
        common: experience.commonEquipmentAcquired,
        magic: experience.magicEquipmentAcquired,
        rare: experience.rareEquipmentAcquired,
        unique: experience.uniqueEquipmentAcquired,
      },
      itemRewarded: experience.equipmentRewarded,
      equippedWithin10Turns: experience.rewardItemsEquippedWithin10Turns,
      observedEquipWindows: experience.rewardItemsObservedWithin10Turns,
      equippedWithin10Rate: rate(
        experience.rewardItemsEquippedWithin10Turns,
        experience.rewardItemsObservedWithin10Turns,
      ),
      equippedWithin10RatePerRun: sortedQuantiles(perRunEquipRates),
      rewardEquippedTurns: experience.rewardItemEquippedTurns,
    },
    uniqueEffects: {
      itemTurns: experience.uniqueEffectItemTurns,
      attackEvents: experience.uniqueEffectAttackEvents,
      triggerEvents: experience.uniqueEffectTriggers,
    },
    risk: {
      opportunities: experience.riskyEncounterOpportunities,
      accepted: experience.riskyEncounterAccepted,
      acceptedWithMajorReward: experience.riskyEncountersWithMajorReward,
      acceptanceRate: rate(
        experience.riskyEncounterAccepted,
        experience.riskyEncounterOpportunities,
      ),
      finalRunDefeats: outcomeCounts.defeat,
    },
    economy: {
      shardsEarned: experience.shardsEarned,
      shardsSpent: experience.shardsSpent,
      salvagedItems: experience.salvagedItems,
      rewardShardConversions: experience.rewardShardConversions,
      forgeLocationsSeen: experience.forgeLocationsSeen,
      forgeLocationsVisited: experience.forgeLocationsVisited,
      craftOpportunities: experience.forgeCraftOpportunities,
      crafts: experience.forgeCrafts,
      runsWithCrafts: playtestRuns.filter((run) => run.experience.forgeCrafts > 0).length,
      runsWithShardsButNoCraftOpportunity: playtestRuns.filter((run) =>
        run.experience.shardsEarned > 0 && run.experience.forgeCraftOpportunities === 0
      ).length,
      goldSpent: experience.goldSpent,
      goldEarned: experience.goldEarned,
      shopsVisited: experience.shopsVisited,
      shopPurchases: experience.shopPurchases,
      inventoryCleanupActions: experience.inventoryCleanupActions,
      cleanupPer100Turns: sortedQuantiles(perRunCleanupRates),
    },
    deathCauses: Object.entries(
      playtestRuns.reduce<Record<string, number>>((causes, run) => {
        if (run.status === 'defeat') {
          const cause = run.deathCauseText ?? '원인 미상';
          causes[cause] = (causes[cause] ?? 0) + 1;
        }
        return causes;
      }, {}),
    ).sort((left, right) => right[1] - left[1]),
    examples: {
      worstRewardStreak: [...playtestRuns].sort((left, right) =>
        right.experience.longestWorthlessRewardStreak - left.experience.longestWorthlessRewardStreak
      ).find((run) => run.experience.longestWorthlessRewardStreak > 0),
      firstVictory: playtestRuns.find((run) => run.status === 'victory'),
      firstLimited: playtestRuns.find((run) => run.status === 'playing'),
    },
    byClassPolicy,
    byFirstRoute: Object.fromEntries(
      [...routeGroups].map(([route, runs]) => [route, {
        runs: runs.length,
        wins: runs.filter((run) => run.status === 'victory').length,
        defeats: runs.filter((run) => run.status === 'defeat').length,
        limited: runs.filter((run) => run.status === 'playing').length,
      }]),
    ),
  };
}

function emptyExperience(): MutableExperience {
  return {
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
}

function pairedDeltas(runs: readonly QaRun[]) {
  const cells = new Map<string, Map<string, QaRun>>();
  for (const entry of runs) {
    const cellKey = `${entry.contentVariant}/${entry.scenarioId}/${entry.split}/${entry.repeatWeighting}/${entry.forgeEnabled}`;
    const runKey = `${entry.run.seed}/${entry.run.classId}/${entry.run.policy}`;
    const cell = cells.get(cellKey) ?? new Map<string, QaRun>();
    cell.set(runKey, entry);
    cells.set(cellKey, cell);
  }
  const scenarios = new Set(runs.map((entry) => entry.scenarioId));
  const splits = new Set(runs.map((entry) => entry.split));
  const comparisons: Array<Record<string, unknown>> = [];

  for (const scenarioId of scenarios) {
    for (const split of splits) {
      const base = cells.get(`current/${scenarioId}/${split}/normal/false`);
      for (const repeatWeighting of REPEAT_WEIGHTINGS) {
        for (const forgeEnabled of [false, true]) {
          if (repeatWeighting === 'normal' && !forgeEnabled) continue;
          const treatment = cells.get(
            `current/${scenarioId}/${split}/${repeatWeighting}/${forgeEnabled}`,
          );
          if (!base || !treatment) continue;
          const commonKeys = [...base.keys()].filter((key) => treatment.has(key));
          const deltas = commonKeys.map((key) => {
            const before = base.get(key)!.run;
            const after = treatment.get(key)!.run;
            return {
              worthlessOffers:
                after.experience.worthlessMajorRewardOffers -
                before.experience.worthlessMajorRewardOffers,
              repeatSignatures:
                after.experience.repeatedPerformanceSignatureCandidates -
                before.experience.repeatedPerformanceSignatureCandidates,
              depth:
                treatment.get(key)!.scenarioId === 'forgotten_kingdom' ||
                treatment.get(key)!.scenarioId === 'seven_citadels'
                  ? after.visitedNodeIds.length - before.visitedNodeIds.length
                  : after.maxFloorReached - before.maxFloorReached,
              endingGold: after.gold - before.gold,
              endingShards: after.reforgeShards - before.reforgeShards,
              win: Number(after.status === 'victory') - Number(before.status === 'victory'),
            };
          });
          const quantilesOf = (key: keyof (typeof deltas)[number]) =>
            sortedQuantiles(deltas.map((delta) => Number(delta[key])));
          comparisons.push({
            scenarioId,
            split,
            treatment: `${repeatWeighting}/${forgeEnabled ? 'forge-on' : 'forge-off'}`,
            pairedRuns: deltas.length,
            medianDeltaVsBaseline: {
              worthlessOffers: quantilesOf('worthlessOffers').median,
              repeatSignatures: quantilesOf('repeatSignatures').median,
              depth: quantilesOf('depth').median,
              endingGold: quantilesOf('endingGold').median,
              endingShards: quantilesOf('endingShards').median,
              win: quantilesOf('win').median,
            },
          });
        }
      }
    }
  }
  return comparisons;
}

function l0ContentDeltas(runs: readonly QaRun[]) {
  const comparisons: Array<Record<string, unknown>> = [];
  const scenarios = new Set(runs.map((entry) => entry.scenarioId));
  const splits = new Set(runs.map((entry) => entry.split));
  for (const scenarioId of scenarios) {
    for (const split of splits) {
      const candidate = runs.filter(
        (entry) =>
          entry.contentVariant === 'current' &&
          entry.scenarioId === scenarioId &&
          entry.split === split &&
          entry.repeatWeighting === 'uniform' &&
          !entry.forgeEnabled,
      );
      const baseline = runs.filter(
        (entry) =>
          entry.contentVariant === 'l0-content' &&
          entry.scenarioId === scenarioId &&
          entry.split === split,
      );
      const baselineByKey = new Map(
        baseline.map((entry) => [
          `${entry.run.seed}/${entry.run.classId}/${entry.run.policy}`,
          entry.run,
        ]),
      );
      const pairs = candidate.flatMap((entry) => {
        const key = `${entry.run.seed}/${entry.run.classId}/${entry.run.policy}`;
        const before = baselineByKey.get(key);
        return before ? [{ before, after: entry.run }] : [];
      });
      if (pairs.length === 0) continue;
      const medianDelta = (select: (before: RunMetric, after: RunMetric) => number) =>
        sortedQuantiles(pairs.map(({ before, after }) => select(before, after))).median;
      comparisons.push({
        scenarioId,
        split,
        baseline: `L0 content @ ${L0_CONTENT_REVISION}, shared current engine/policy`,
        candidate: 'current content, same seed/class/policy, repeat weighting off, forge off',
        pairedRuns: pairs.length,
        medianDeltaCurrentMinusL0: {
          worthlessOffers: medianDelta(
            (before, after) =>
              after.experience.worthlessMajorRewardOffers -
              before.experience.worthlessMajorRewardOffers,
          ),
          repeatSignatures: medianDelta(
            (before, after) =>
              after.experience.repeatedPerformanceSignatureCandidates -
              before.experience.repeatedPerformanceSignatureCandidates,
          ),
          depth: medianDelta((before, after) =>
            scenarioId === 'forgotten_kingdom' || scenarioId === 'seven_citadels'
              ? after.visitedNodeIds.length - before.visitedNodeIds.length
              : after.maxFloorReached - before.maxFloorReached,
          ),
          endingGold: medianDelta((before, after) => after.gold - before.gold),
          win: medianDelta(
            (before, after) =>
              Number(after.status === 'victory') - Number(before.status === 'victory'),
          ),
        },
      });
    }
  }
  return comparisons;
}

function runQaBatch(): void {
  const args = process.argv.slice(2);
  let seedTag = 'qa-p';
  let evaluationSeeds = 3;
  let holdoutSeeds = 2;
  let maxSteps = 3500;
  let selectedScenario: (typeof SCENARIOS)[number] | undefined;
  let fixtureSamples = 1000;
  let includeL0Content = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--seed-tag' && args[index + 1]) {
      seedTag = args[++index]!;
    } else if (arg === '--evaluation-seeds' && args[index + 1]) {
      evaluationSeeds = Math.max(0, Number(args[++index]) || 0);
    } else if (arg === '--holdout-seeds' && args[index + 1]) {
      holdoutSeeds = Math.max(0, Number(args[++index]) || 0);
    } else if (arg === '--max-steps' && args[index + 1]) {
      maxSteps = Math.max(50, Number(args[++index]) || 3500);
    } else if (arg === '--scenario') {
      const value = args[++index];
      selectedScenario = SCENARIOS.find((scenario) => scenario === value);
      if (selectedScenario === undefined) {
        process.stderr.write(`--scenario: ${SCENARIOS.join(', ')} 중 하나를 지정하세요.\n`);
        process.exitCode = 2;
        return;
      }
    } else if (arg === '--fixture-samples' && args[index + 1]) {
      fixtureSamples = Math.max(1, Number(args[++index]) || 1000);
    } else if (arg === '--include-l0-content') {
      includeL0Content = true;
    }
  }

  const content = getNodeContentPack();
  const scenarios = selectedScenario ? [selectedScenario] : SCENARIOS;
  const seeds: Readonly<Record<Split, readonly string[]>> = {
    evaluation: Array.from(
      { length: evaluationSeeds },
      (_, index) => `${seedTag}-eval-${index + 1}`,
    ),
    holdout: Array.from(
      { length: holdoutSeeds },
      (_, index) => `${seedTag}-holdout-${index + 1}`,
    ),
  };
  const allRuns: QaRun[] = [];
  const startedAt = Date.now();

  for (const scenarioId of scenarios) {
    for (const split of ['evaluation', 'holdout'] as const) {
      for (const repeatWeighting of REPEAT_WEIGHTINGS) {
        for (const forgeEnabled of [false, true]) {
          const scenarioContent = contentWithForge(content, scenarioId, forgeEnabled);
          for (const seed of seeds[split]) {
            for (const classId of CLASSES) {
              for (const policy of POLICIES) {
                const run = simulateRun(
                  `${scenarioId}-${seed}`,
                  classId,
                  policy,
                  maxSteps,
                  scenarioId,
                  scenarioContent,
                  {
                    majorRewardRepeatWeighting: repeatWeighting,
                    forgePolicy: 'opportunistic',
                    firstRouteNodeId: FIRST_ROUTES[scenarioId]?.[policy],
                  },
                );
                allRuns.push({
                  contentVariant: 'current',
                  scenarioId,
                  split,
                  repeatWeighting,
                  forgeEnabled,
                  run,
                });
              }
            }
          }
          process.stderr.write(
            `[완료] ${scenarioId} ${split} 반복=${repeatWeighting} 대장간=${forgeEnabled ? '켜짐' : '꺼짐'} 런=${seeds[split].length * CLASSES.length * POLICIES.length}\n`,
          );
        }
      }
    }
  }

  let l0ContentVersion: string | undefined;
  if (includeL0Content) {
    const l0Content = contentAtRevision(L0_CONTENT_REVISION);
    l0ContentVersion = l0Content.version;
    for (const scenarioId of scenarios) {
      for (const split of ['evaluation', 'holdout'] as const) {
        for (const seed of seeds[split]) {
          for (const classId of CLASSES) {
            for (const policy of POLICIES) {
              const run = simulateRun(
                `${scenarioId}-${seed}`,
                classId,
                policy,
                maxSteps,
                scenarioId,
                contentWithForge(l0Content, scenarioId, false),
                {
                  majorRewardRepeatWeighting: 'uniform',
                  forgePolicy: 'opportunistic',
                  firstRouteNodeId: FIRST_ROUTES[scenarioId]?.[policy],
                },
              );
              allRuns.push({
                contentVariant: 'l0-content',
                scenarioId,
                split,
                repeatWeighting: 'uniform',
                forgeEnabled: false,
                run,
              });
            }
          }
        }
        process.stderr.write(
          `[완료] L0 콘텐츠 ${scenarioId} ${split} 런=${seeds[split].length * CLASSES.length * POLICIES.length}\n`,
        );
      }
    }
  }

  const groups = new Map<string, QaRun[]>();
  for (const entry of allRuns) {
    const key = `${entry.contentVariant}/${entry.scenarioId}/${entry.split}/${entry.repeatWeighting}/${entry.forgeEnabled}`;
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }

  const report = {
    protocol: {
      engineVersion: ENGINE_VERSION,
      contentVersion: content.version,
      l0ContentRevision: includeL0Content ? L0_CONTENT_REVISION : null,
      l0ContentVersion,
      scenarioIds: scenarios,
      classes: CLASSES,
      policies: POLICIES,
      firstRoutes: FIRST_ROUTES,
      evaluationSeeds: seeds.evaluation,
      holdoutSeeds: seeds.holdout,
      maxSteps,
      pairedKeys: 'scenarioId + split + seed + classId + policy',
      repeatWeighting: {
        normal: '현재 소유/획득/제시/엄격 열등 가중치와 새 고유 후보 보너스',
        uniform: '반복 패널티만 1로 중립화; 첫 고유 후보 보너스는 유지',
      },
      forgeVariant: '시나리오의 reforgeEnabled=false 콘텐츠 변형; 제품 옵션은 추가하지 않음',
      commonPolicy: 'forge opportunistic; PlayerObservation 기반 선택, 대장간 off에서는 미노출',
      totalRuns: allRuns.length,
      elapsedSeconds: Math.round((Date.now() - startedAt) / 1000),
    },
    fixedOfferFixture: fixedOfferFixture(content, fixtureSamples),
    groups: [...groups.values()].map(summarizeRuns),
    pairedDeltas: pairedDeltas(allRuns),
    l0ContentPairedDeltas: l0ContentDeltas(allRuns),
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  process.argv[1]?.endsWith('loot-qa.ts');

if (isEntryPoint) {
  runQaBatch();
}
