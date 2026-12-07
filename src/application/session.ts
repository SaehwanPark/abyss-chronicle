import { z } from 'zod';
import {
  createNewRun,
  deserializeSave,
  DIRECTION_DELTAS,
  directionBetween,
  DIRECTIONS,
  effectiveAttack,
  effectiveDefense,
  findPath,
  getCurrentFloorState,
  inBounds,
  offsetCoord,
  sameCoord,
  serializeSave,
  stepGame,
  type Actor,
  type Coord,
  type Direction,
  type GameAction,
  type GameEvent,
  type GameRejection,
  type GameState,
  type GameStatus,
  type GroundItem,
  type ItemInstance,
  type TileKind,
} from '../engine/index.ts';

/** 관찰 가능한 타일 (미탐색 타일은 'unknown'으로 마스킹됨) */
export type ObservedTile = TileKind | 'unknown';

/** 플레이어에게 허용된 행동 요약 */
export interface LegalActionSummary {
  readonly action: GameAction;
  readonly kind:
    | 'move'
    | 'attack'
    | 'wait'
    | 'rest_turn'
    | 'use_exit'
    | 'descend'
    | 'ascend'
    | 'pickup'
    | 'use_item'
    | 'equip_item'
    | 'drop_item';
  readonly label?: string;
}

/**
 * 플레이어와 동등한 관찰(Observation) 객체.
 * 시야 밖 적, 미탐색 타일, 미탐색 층, 내부 RNG 상태 등 숨겨진 정보를 절대 포함하지 않습니다.
 */
export interface PlayerObservation {
  readonly version: string;
  readonly seed: string;
  readonly turn: number;
  readonly status: GameStatus;
  readonly currentFloor: number;
  readonly totalFloors: number;
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly tiles: readonly (readonly ObservedTile[])[];
  readonly visible: readonly (readonly boolean[])[];
  readonly player: Actor;
  readonly effectiveAttack: number;
  readonly effectiveDefense: number;
  readonly visibleEnemies: readonly Actor[];
  readonly visibleGroundItems: readonly GroundItem[];
  readonly itemsHere: readonly ItemInstance[];
  readonly onExit: boolean;
  readonly onStairs: 'down' | 'up' | 'exit' | null;
  readonly recentEvents: readonly GameEvent[];
  readonly legalActions: readonly LegalActionSummary[];
}

export type SessionActionResult =
  | {
      readonly ok: true;
      readonly observation: PlayerObservation;
      readonly events: readonly GameEvent[];
    }
  | (GameRejection & { readonly observation: PlayerObservation });

export interface MultiStepResult {
  readonly stepsTaken: number;
  readonly stoppedReason:
    | 'arrived'
    | 'new_threat_spotted'
    | 'took_damage'
    | 'item_spotted'
    | 'healed_full'
    | 'fully_explored'
    | 'game_over'
    | 'unreachable'
    | 'rejected'
    | 'step_limit';
  readonly events: readonly GameEvent[];
  readonly observation: PlayerObservation;
}

/** 경계 입력 검증용 Zod 스키마 */
export const GameActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('move'),
    dir: z.enum(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']),
  }),
  z.object({ type: z.literal('wait') }),
  z.object({ type: z.literal('rest_turn') }),
  z.object({ type: z.literal('use_exit') }),
  z.object({ type: z.literal('descend') }),
  z.object({ type: z.literal('ascend') }),
  z.object({ type: z.literal('pickup') }),
  z.object({ type: z.literal('use_item'), itemId: z.string().min(1) }),
  z.object({ type: z.literal('equip_item'), itemId: z.string().min(1) }),
  z.object({ type: z.literal('drop_item'), itemId: z.string().min(1) }),
]);

/** 게임 상태를 플레이어 관찰 객체로 투영합니다 (숨겨진 정보 차단). */
export function projectObservation(
  state: GameState,
  recentEventLimit = 14,
): PlayerObservation {
  const floor = getCurrentFloorState(state);
  const tiles: ObservedTile[][] = floor.map.tiles.map((row, y) =>
    row.map((tile, x) => (floor.explored[y]?.[x] ? tile : 'unknown')),
  );

  const visibleEnemies = floor.enemies.filter(
    (enemy) =>
      enemy.hp > 0 && Boolean(state.visible[enemy.pos.y]?.[enemy.pos.x]),
  );

  const visibleGroundItems = floor.groundItems.filter((g) =>
    Boolean(floor.explored[g.pos.y]?.[g.pos.x]),
  );

  const itemsHere = visibleGroundItems
    .filter((g) => sameCoord(g.pos, state.player.pos))
    .map((g) => g.item);

  const currentTile = tiles[state.player.pos.y]?.[state.player.pos.x];
  const onStairs: PlayerObservation['onStairs'] =
    currentTile === 'stairs_exit'
      ? 'exit'
      : currentTile === 'stairs_down'
        ? 'down'
        : currentTile === 'stairs_up'
          ? 'up'
          : null;

  const onExit = onStairs === 'exit';
  const legalActions: LegalActionSummary[] = [];

  if (state.status === 'playing') {
    for (const dir of DIRECTIONS) {
      const dest = offsetCoord(state.player.pos, dir);
      if (!inBounds(floor.map, dest)) continue;
      const tile = tiles[dest.y]?.[dest.x];
      if (!tile || tile === 'unknown' || tile === 'wall') continue;

      const enemy = visibleEnemies.find((e) => sameCoord(e.pos, dest));
      if (enemy) {
        legalActions.push({
          action: { type: 'move', dir },
          kind: 'attack',
          label: enemy.name,
        });
      } else {
        legalActions.push({
          action: { type: 'move', dir },
          kind: 'move',
        });
      }
    }

    legalActions.push({ action: { type: 'wait' }, kind: 'wait' });

    if (visibleEnemies.length === 0 && state.player.hp < state.player.maxHp) {
      legalActions.push({ action: { type: 'rest_turn' }, kind: 'rest_turn' });
    }

    if (itemsHere.length > 0) {
      legalActions.push({
        action: { type: 'pickup' },
        kind: 'pickup',
        label: itemsHere[0]!.name,
      });
    }

    for (const item of state.player.inventory) {
      if (item.kind === 'consumable') {
        legalActions.push({
          action: { type: 'use_item', itemId: item.id },
          kind: 'use_item',
          label: item.name,
        });
      } else {
        legalActions.push({
          action: { type: 'equip_item', itemId: item.id },
          kind: 'equip_item',
          label: item.name,
        });
      }
    }

    if (onStairs === 'exit') {
      legalActions.push({ action: { type: 'use_exit' }, kind: 'use_exit' });
    } else if (onStairs === 'down') {
      legalActions.push({ action: { type: 'descend' }, kind: 'descend' });
    } else if (onStairs === 'up') {
      legalActions.push({ action: { type: 'ascend' }, kind: 'ascend' });
    }
  }

  return {
    version: state.version,
    seed: state.seed,
    turn: state.turn,
    status: state.status,
    currentFloor: state.currentFloor,
    totalFloors: state.totalFloors,
    mapWidth: floor.map.width,
    mapHeight: floor.map.height,
    tiles,
    visible: state.visible,
    player: state.player,
    effectiveAttack: effectiveAttack(state.player),
    effectiveDefense: effectiveDefense(state.player),
    visibleEnemies,
    visibleGroundItems,
    itemsHere,
    onExit,
    onStairs,
    recentEvents: state.eventLog.slice(-recentEventLimit),
    legalActions,
  };
}

/** 알려진(explored) 타일만을 이용해 목표 지점까지의 경로를 계산합니다. */
export function findKnownPath(
  obs: PlayerObservation,
  goal: Coord,
): Coord[] | null {
  return findPath(
    obs.player.pos,
    goal,
    obs.mapWidth,
    obs.mapHeight,
    (c) => {
      const tile = obs.tiles[c.y]?.[c.x];
      if (!tile || tile === 'unknown' || tile === 'wall') return false;
      if (sameCoord(c, goal)) return true;
      return !obs.visibleEnemies.some((e) => sameCoord(e.pos, c));
    },
  );
}

/** 알려진 타일 중에서 미탐색 타일('unknown')과 인접한 가장 가까운 탐색 경계 타일을 BFS로 찾습니다. */
function findNearestExplorationTarget(obs: PlayerObservation): Coord | null {
  const visited = new Set<string>([`${obs.player.pos.x},${obs.player.pos.y}`]);
  const queue: Coord[] = [obs.player.pos];

  while (queue.length > 0) {
    const current = queue.shift()!;
    let touchesUnknown = false;

    for (const dir of DIRECTIONS) {
      const d = DIRECTION_DELTAS[dir];
      const nx = current.x + d.x;
      const ny = current.y + d.y;
      if (nx < 0 || nx >= obs.mapWidth || ny < 0 || ny >= obs.mapHeight) {
        continue;
      }
      const nTile = obs.tiles[ny]?.[nx];
      if (nTile === 'unknown') {
        touchesUnknown = true;
        break;
      }
    }

    if (touchesUnknown && !sameCoord(current, obs.player.pos)) {
      return current;
    }

    for (const dir of DIRECTIONS) {
      const d = DIRECTION_DELTAS[dir];
      const nx = current.x + d.x;
      const ny = current.y + d.y;
      if (nx < 0 || nx >= obs.mapWidth || ny < 0 || ny >= obs.mapHeight) {
        continue;
      }
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      const tile = obs.tiles[ny]?.[nx];
      if (!tile || tile === 'unknown' || tile === 'wall') continue;
      if (obs.visibleEnemies.some((e) => e.pos.x === nx && e.pos.y === ny)) {
        continue;
      }
      visited.add(key);
      queue.push({ x: nx, y: ny });
    }
  }

  return null;
}

/**
 * 브라우저, CLI, MCP, 저장소가 공유하는 단일 세션 경계입니다.
 */
export class GameSession {
  private state: GameState;

  constructor(seed: string, totalFloors = 3) {
    this.state = createNewRun(seed, totalFloors);
  }

  /** 새로운 시드로 런을 초기화합니다. */
  public reset(seed: string, totalFloors = 3): PlayerObservation {
    this.state = createNewRun(seed, totalFloors);
    return this.observe();
  }

  /** 현재 플레이어 관찰 정보를 반환합니다. */
  public observe(): PlayerObservation {
    return projectObservation(this.state);
  }

  /** 현재 허용된 행동 목록을 반환합니다. */
  public legalActions(): readonly LegalActionSummary[] {
    return this.observe().legalActions;
  }

  /** 커서 이후의 도메인 이벤트를 반환합니다. */
  public getEvents(cursor = 0): {
    readonly events: readonly GameEvent[];
    readonly nextCursor: number;
  } {
    const safeCursor = Math.max(
      0,
      Math.min(cursor, this.state.eventLog.length),
    );
    return {
      events: this.state.eventLog.slice(safeCursor),
      nextCursor: this.state.eventLog.length,
    };
  }

  /** 경계 검증을 거쳐 단일 행동을 실행합니다. */
  public act(rawAction: unknown): SessionActionResult {
    const parsed = GameActionSchema.safeParse(rawAction);
    if (!parsed.success) {
      return {
        ok: false,
        reason: 'invalid_command',
        message: `잘못된 명령 형식입니다: ${parsed.error.message}`,
        observation: this.observe(),
      };
    }

    const result = stepGame(this.state, parsed.data);
    if (!result.ok) {
      return {
        ...result,
        observation: this.observe(),
      };
    }

    this.state = result.state;
    return {
      ok: true,
      observation: this.observe(),
      events: result.events,
    };
  }

  /** 알려진 타일 경로를 따라 목표 지점까지 안전하게 다중 스텝 이동합니다. */
  public stepTowards(target: Coord, maxSteps = 40): MultiStepResult {
    const collectedEvents: GameEvent[] = [];
    let stepsTaken = 0;

    for (let step = 0; step < maxSteps; step += 1) {
      const obs = this.observe();
      if (obs.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: obs,
        };
      }
      if (sameCoord(obs.player.pos, target)) {
        return {
          stepsTaken,
          stoppedReason: 'arrived',
          events: collectedEvents,
          observation: obs,
        };
      }
      if (stepsTaken > 0 && obs.visibleEnemies.length > 0) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: obs,
        };
      }

      const path = findKnownPath(obs, target);
      const nextTile = path?.[0];
      if (!nextTile) {
        return {
          stepsTaken,
          stoppedReason: 'unreachable',
          events: collectedEvents,
          observation: obs,
        };
      }

      const dir: Direction | null = directionBetween(obs.player.pos, nextTile);
      if (!dir) {
        return {
          stepsTaken,
          stoppedReason: 'unreachable',
          events: collectedEvents,
          observation: obs,
        };
      }

      const prevEnemyIds = new Set(obs.visibleEnemies.map((e) => e.id));
      const hpBefore = obs.player.hp;
      const res = this.act({ type: 'move', dir });
      if (!res.ok) {
        return {
          stepsTaken,
          stoppedReason: 'rejected',
          events: collectedEvents,
          observation: res.observation,
        };
      }

      stepsTaken += 1;
      collectedEvents.push(...res.events);

      if (res.observation.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.player.hp < hpBefore) {
        return {
          stepsTaken,
          stoppedReason: 'took_damage',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.visibleEnemies.some((e) => !prevEnemyIds.has(e.id))) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (sameCoord(res.observation.player.pos, target)) {
        return {
          stepsTaken,
          stoppedReason: 'arrived',
          events: collectedEvents,
          observation: res.observation,
        };
      }
    }

    return {
      stepsTaken,
      stoppedReason: 'step_limit',
      events: collectedEvents,
      observation: this.observe(),
    };
  }

  /**
   * 안전한 자동 탐색: 알려진 미탐색 경계를 향해 한 칸씩 이동하며
   * 적 발견, 피해, 발밑 아이템 발견, 또는 탐색 완료 시 즉시 중단합니다.
   */
  public autoExplore(maxSteps = 80): MultiStepResult {
    const collectedEvents: GameEvent[] = [];
    let stepsTaken = 0;

    for (let step = 0; step < maxSteps; step += 1) {
      const obs = this.observe();
      if (obs.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: obs,
        };
      }
      if (obs.visibleEnemies.length > 0) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: obs,
        };
      }

      const target = findNearestExplorationTarget(obs);
      if (!target) {
        return {
          stepsTaken,
          stoppedReason: 'fully_explored',
          events: collectedEvents,
          observation: obs,
        };
      }

      const path = findKnownPath(obs, target);
      const nextTile = path?.[0];
      if (!nextTile) {
        return {
          stepsTaken,
          stoppedReason: 'unreachable',
          events: collectedEvents,
          observation: obs,
        };
      }

      const dir = directionBetween(obs.player.pos, nextTile);
      if (!dir) {
        return {
          stepsTaken,
          stoppedReason: 'unreachable',
          events: collectedEvents,
          observation: obs,
        };
      }

      const hpBefore = obs.player.hp;
      const res = this.act({ type: 'move', dir });
      if (!res.ok) {
        return {
          stepsTaken,
          stoppedReason: 'rejected',
          events: collectedEvents,
          observation: res.observation,
        };
      }

      stepsTaken += 1;
      collectedEvents.push(...res.events);

      if (res.observation.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.player.hp < hpBefore) {
        return {
          stepsTaken,
          stoppedReason: 'took_damage',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.visibleEnemies.length > 0) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.itemsHere.length > 0) {
        return {
          stepsTaken,
          stoppedReason: 'item_spotted',
          events: collectedEvents,
          observation: res.observation,
        };
      }
    }

    return {
      stepsTaken,
      stoppedReason: 'step_limit',
      events: collectedEvents,
      observation: this.observe(),
    };
  }

  /**
   * 안전한 휴식: 적이 시야에 없을 때 체력이 가득 찰 때까지 턴을 보내며 회복합니다.
   * 적 발견, 피해, 회복 완료 시 즉시 중단합니다.
   */
  public rest(maxTurns = 40): MultiStepResult {
    const collectedEvents: GameEvent[] = [];
    let stepsTaken = 0;

    for (let turn = 0; turn < maxTurns; turn += 1) {
      const obs = this.observe();
      if (obs.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: obs,
        };
      }
      if (obs.visibleEnemies.length > 0) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: obs,
        };
      }
      if (obs.player.hp >= obs.player.maxHp) {
        return {
          stepsTaken,
          stoppedReason: 'healed_full',
          events: collectedEvents,
          observation: obs,
        };
      }

      const hpBefore = obs.player.hp;
      const res = this.act({ type: 'rest_turn' });
      if (!res.ok) {
        return {
          stepsTaken,
          stoppedReason: 'rejected',
          events: collectedEvents,
          observation: res.observation,
        };
      }

      stepsTaken += 1;
      collectedEvents.push(...res.events);

      if (res.observation.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.player.hp < hpBefore) {
        return {
          stepsTaken,
          stoppedReason: 'took_damage',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.visibleEnemies.length > 0) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.player.hp >= res.observation.player.maxHp) {
        return {
          stepsTaken,
          stoppedReason: 'healed_full',
          events: collectedEvents,
          observation: res.observation,
        };
      }
    }

    return {
      stepsTaken,
      stoppedReason: 'step_limit',
      events: collectedEvents,
      observation: this.observe(),
    };
  }

  /** 현재 런을 직렬화하여 저장 문자열을 반환합니다. */
  public exportSave(): string {
    return serializeSave(this.state);
  }

  /** 저장 문자열을 검증하고 현재 세션에 복원합니다. */
  public loadSave(
    raw: string,
  ):
    | { readonly ok: true; readonly observation: PlayerObservation }
    | { readonly ok: false; readonly message: string } {
    const loaded = deserializeSave(raw);
    if (!loaded.ok) {
      return loaded;
    }
    this.state = loaded.state;
    return { ok: true, observation: this.observe() };
  }

  /** 권위 있는 내부 상태를 직렬화용으로 내보냅니다 (테스트 전용). */
  public exportState(): GameState {
    return this.state;
  }
}
