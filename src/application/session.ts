import { z } from 'zod';
import {
  createNewRun,
  directionBetween,
  DIRECTIONS,
  findPath,
  inBounds,
  offsetCoord,
  sameCoord,
  stepGame,
  type Actor,
  type Coord,
  type Direction,
  type GameAction,
  type GameEvent,
  type GameRejection,
  type GameState,
  type GameStatus,
  type TileKind,
} from '../engine/index.ts';

/** 관찰 가능한 타일 (미탐색 타일은 'unknown'으로 마스킹됨) */
export type ObservedTile = TileKind | 'unknown';

/** 플레이어에게 허용된 행동 요약 */
export interface LegalActionSummary {
  readonly action: GameAction;
  readonly kind: 'move' | 'attack' | 'wait' | 'use_exit';
  readonly targetName?: string;
}

/**
 * 플레이어와 동등한 관찰(Observation) 객체.
 * 시야 밖 적, 미탐색 타일, 내부 RNG 상태 등 숨겨진 정보를 절대 포함하지 않습니다.
 */
export interface PlayerObservation {
  readonly version: string;
  readonly seed: string;
  readonly turn: number;
  readonly status: GameStatus;
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly tiles: readonly (readonly ObservedTile[])[];
  readonly visible: readonly (readonly boolean[])[];
  readonly player: Actor;
  readonly visibleEnemies: readonly Actor[];
  readonly onExit: boolean;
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
  z.object({ type: z.literal('use_exit') }),
]);

/** 게임 상태를 플레이어 관찰 객체로 투영합니다 (숨겨진 정보 차단). */
export function projectObservation(
  state: GameState,
  recentEventLimit = 12,
): PlayerObservation {
  const tiles: ObservedTile[][] = state.map.tiles.map((row, y) =>
    row.map((tile, x) => (state.explored[y]?.[x] ? tile : 'unknown')),
  );

  const visibleEnemies = state.enemies.filter(
    (enemy) => enemy.hp > 0 && Boolean(state.visible[enemy.pos.y]?.[enemy.pos.x]),
  );

  const onExit = sameCoord(state.player.pos, state.map.exitPos);
  const legalActions: LegalActionSummary[] = [];

  if (state.status === 'playing') {
    for (const dir of DIRECTIONS) {
      const dest = offsetCoord(state.player.pos, dir);
      if (!inBounds(state.map, dest)) continue;
      const tile = tiles[dest.y]?.[dest.x];
      if (!tile || tile === 'unknown' || tile === 'wall') continue;

      const enemy = visibleEnemies.find((e) => sameCoord(e.pos, dest));
      if (enemy) {
        legalActions.push({
          action: { type: 'move', dir },
          kind: 'attack',
          targetName: enemy.name,
        });
      } else {
        legalActions.push({
          action: { type: 'move', dir },
          kind: 'move',
        });
      }
    }

    legalActions.push({ action: { type: 'wait' }, kind: 'wait' });

    if (onExit) {
      legalActions.push({ action: { type: 'use_exit' }, kind: 'use_exit' });
    }
  }

  return {
    version: state.version,
    seed: state.seed,
    turn: state.turn,
    status: state.status,
    mapWidth: state.map.width,
    mapHeight: state.map.height,
    tiles,
    visible: state.visible,
    player: state.player,
    visibleEnemies,
    onExit,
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

/**
 * 브라우저, CLI, MCP가 공유하는 단일 세션 경계입니다.
 */
export class GameSession {
  private state: GameState;

  constructor(seed: string) {
    this.state = createNewRun(seed);
  }

  /** 새로운 시드로 런을 초기화합니다. */
  public reset(seed: string): PlayerObservation {
    this.state = createNewRun(seed);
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
    const safeCursor = Math.max(0, Math.min(cursor, this.state.eventLog.length));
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

  /**
   * 알려진 타일 경로를 따라 목표 지점까지 안전하게 다중 스텝 이동합니다.
   * 매 스텝마다 재검증하며, 새 적 발견/피해/게임 종료 시 즉시 중단합니다.
   */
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

      // 이미 시야에 적이 보이면 자동 다중 이동 중단 (인접한 적 1칸 클릭은 단일 act로 처리)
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

      const spottedNewEnemy = res.observation.visibleEnemies.some(
        (e) => !prevEnemyIds.has(e.id),
      );
      if (spottedNewEnemy) {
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

  /** 권위 있는 내부 상태를 직렬화용으로 내보냅니다 (저장/테스트 전용). */
  public exportState(): GameState {
    return this.state;
  }
}
