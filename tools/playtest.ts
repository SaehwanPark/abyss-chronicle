import {
  findKnownPath,
  GameSession,
  type PlayerObservation,
} from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { chebyshevDistance, directionBetween } from '../src/engine/index.ts';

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
}

function chooseActionForPolicy(
  obs: PlayerObservation,
  policy: PolicyName,
  session: GameSession,
): 'done' | 'auto_explore' | 'rest' | 'acted' {
  if (obs.status !== 'playing') return 'done';

  // 공통: 유물 위면 즉시 회수, 아이템 위면 줍기
  if (obs.relicHere || obs.itemsHere.length > 0) {
    session.act({ type: 'pickup' });
    return 'acted';
  }

  // 공통: 목표 달성 후 탈출 계단이면 탈출
  if (obs.onStairs === 'exit' && (!obs.relicRequired || obs.relicCollected)) {
    session.act({ type: 'descend' });
    return 'acted';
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
  if (obs.pendingBossReward && obs.pendingBossReward.choices[0]) {
    session.act({
      type: 'claim_boss_reward',
      itemId: obs.pendingBossReward.choices[0].id,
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

  // 장비가 가방에 있고 미장착이면 장착
  const gear = obs.player.inventory.find(
    (i) => i.kind === 'weapon' || i.kind === 'armor',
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

    // 공격/방어 정책별 스킬 사용
    if (policy !== 'resource_conserving') {
      const usableSkill = obs.skills.find(
        (s) =>
          s.usableNow &&
          (s.target === 'self'
            ? policy === 'defensive'
            : dist <= s.range),
      );
      if (usableSkill) {
        const res = session.act(
          usableSkill.target === 'self'
            ? { type: 'use_skill', skillId: usableSkill.id }
            : {
                type: 'use_skill',
                skillId: usableSkill.id,
                target: nearest.pos,
              },
        );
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

    if (policy === 'exploration_focused' && obs.onStairs === 'down') {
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

  // 내려가는 계단 위이고 탐색 위주가 아니면 하강
  if (obs.onStairs === 'down') {
    session.act({ type: 'descend' });
    return 'acted';
  }

  // 알려진 내려가는 계단 찾기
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
): RunMetric {
  const content = getNodeContentPack();
  const session = new GameSession(seed, content, undefined, 'crypt_relic', classId);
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
  };
}

function runBatchCli(): void {
  const seeds = ['bal-1', 'bal-2', 'bal-3', 'bal-4', 'bal-5'];
  const policies: PolicyName[] = [
    'aggressive',
    'defensive',
    'resource_conserving',
    'exploration_focused',
  ];
  const classes = ['warrior', 'pyromancer', 'rogue', 'paladin'];

  process.stdout.write('[굴마실 헤드리스 정책 시뮬레이션]\n');
  for (const cls of classes) {
    for (const pol of policies) {
      const results = seeds.map((s) => simulateRun(s, cls, pol));
      const wins = results.filter((r) => r.status === 'victory').length;
      const avgTurns = Math.round(
        results.reduce((acc, r) => acc + r.turns, 0) / results.length,
      );
      const avgFloor = (
        results.reduce((acc, r) => acc + r.maxFloorReached, 0) / results.length
      ).toFixed(1);
      process.stdout.write(
        `- 직업=${cls.padEnd(10)} | 정책=${pol.padEnd(20)} | 승률=${wins}/${seeds.length} | 평균턴=${avgTurns} | 평균도달층=${avgFloor}\n`,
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
