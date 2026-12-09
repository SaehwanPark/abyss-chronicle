import {
  findKnownPath,
  GameSession,
  type PlayerObservation,
} from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import type { ContentPack } from '../src/content/schema.ts';
import {
  chebyshevDistance,
  compareEquipment,
  directionBetween,
  DIRECTIONS,
  formatDeathCause,
  offsetCoord,
  resolveSkillAreaAndTargets,
} from '../src/engine/index.ts';

export type PolicyName =
  | 'aggressive'
  | 'defensive'
  | 'resource_conserving'
  | 'exploration_focused';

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
  readonly deathCauseText?: string | undefined;
}

function scoreEquipmentUpgrade(
  candidate: NonNullable<PlayerObservation['player']['equippedWeapon']>,
  obs: PlayerObservation,
): number {
  const equipped =
    candidate.kind === 'weapon'
      ? obs.player.equippedWeapon
      : obs.player.equippedArmor;
  const cmp = compareEquipment(candidate, equipped);
  if (obs.classId === 'ranger') {
    if (candidate.kind === 'weapon' && candidate.weaponType !== 'bow') return -999;
    return (
      cmp.rangedPowerDiff * 10 +
      cmp.defenseDiff * 3 +
      cmp.maxStaminaDiff * 2 +
      cmp.maxHpDiff
    );
  }
  if (obs.classId === 'pyromancer') {
    if (candidate.kind === 'weapon' && candidate.weaponType !== 'staff') return -999;
    return (
      cmp.spellPowerDiff * 10 +
      cmp.maxManaDiff * 2 +
      cmp.defenseDiff * 3 +
      cmp.maxHpDiff
    );
  }
  if (
    candidate.kind === 'weapon' &&
    (candidate.weaponType === 'bow' || candidate.weaponType === 'staff')
  ) {
    return -999;
  }
  return (
    cmp.meleePowerDiff * 10 +
    cmp.defenseDiff * 5 +
    cmp.maxHpDiff * 2 +
    cmp.spellPowerDiff * (obs.classId === 'paladin' ? 2 : 0)
  );
}

function chooseActionForPolicy(
  obs: PlayerObservation,
  policy: PolicyName,
  session: GameSession,
): 'done' | 'auto_explore' | 'rest' | 'acted' {
  if (obs.status !== 'playing') return 'done';

  // 공통: 주요 보상(보스/보물함) 후보가 있으면 직업 적합도 기준으로 선택 (가방 만석 시 소모품 외 하위 장비 1개 버리기)
  if (obs.pendingBossReward) {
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

  // 안전 상점 위에서 치유 물약이 없으면 구매 (0턴)
  if (obs.shopHere && obs.visibleEnemies.length === 0) {
    const hasHeal = obs.player.inventory.some(
      (i) => i.kind === 'consumable' && (i.healAmount ?? 0) > 0,
    );
    if (!hasHeal) {
      const healStock = obs.shopHere.stock.find(
        (s) =>
          !s.sold &&
          s.item.kind === 'consumable' &&
          (s.item.healAmount ?? 0) > 0 &&
          obs.gold >= s.price,
      );
      if (healStock) {
        session.act({ type: 'buy_item', itemId: healStock.item.id });
      }
    }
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

    if (policy === 'exploration_focused' && obs.onStairs === 'down' && !obs.gateSealed) {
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
  }

  // 내려가는 계단 위이고 탐색 위주가 아니면 하강 (관문 봉인 시 제외)
  if (obs.onStairs === 'down' && !obs.gateSealed) {
    session.act({ type: 'descend' });
    return 'acted';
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
  session.act({ type: 'wait' });
  return 'acted';
}

/** 단일 시드, 직업, 정책으로 헤드리스 플레이테스트를 실행합니다 (오직 PlayerObservation 사용). */
export function simulateRun(
  seed: string,
  classId: string,
  policy: PolicyName,
  maxSteps = 300,
  scenarioId = 'crypt_relic',
  contentPack?: ContentPack,
): RunMetric {
  const content = contentPack ?? getNodeContentPack();
  const session = new GameSession(seed, content, undefined, scenarioId, classId);
  let maxFloorReached = 1;

  for (let step = 0; step < maxSteps; step += 1) {
    const obs = session.observe();
    maxFloorReached = Math.max(maxFloorReached, obs.currentFloor);
    const res = chooseActionForPolicy(obs, policy, session);
    if (res === 'done') break;
  }

  const finalObs = session.observe();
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
    deathCauseText:
      finalObs.status === 'defeat'
        ? formatDeathCause(finalObs.deathCause)
        : undefined,
  };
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

  process.stdout.write(
    `[굴마실 헤드리스 정책 시뮬레이션] scenario=${scenarioId} | seeds=${seedCount} (${prefix}-1..${seedCount}) | maxSteps=${maxSteps}\n`,
  );
  for (const cls of classes) {
    for (const pol of policies) {
      const results = seeds.map((s) =>
        simulateRun(s, cls, pol, maxSteps, scenarioId),
      );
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
      process.stdout.write(
        `- 직업=${cls.padEnd(10)} | 정책=${pol.padEnd(20)} | 승=${wins} 패=${defeats} 제한=${timeouts} | 평균턴=${avgTurns} | 평균층=${avgFloor} | Lv=${avgLv} | 골드=${avgGold}G\n`,
      );
    }
  }
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  process.argv[1]?.endsWith('playtest.ts');

if (isEntryPoint) {
  runBatchCli();
}
