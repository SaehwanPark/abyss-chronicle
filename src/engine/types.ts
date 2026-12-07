import type { RngState } from './rng.ts';

/** 2차원 격자 좌표 */
export interface Coord {
  readonly x: number;
  readonly y: number;
}

/** 8방향 이동/공격 방향 */
export type Direction = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export const DIRECTIONS: readonly Direction[] = [
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
  'nw',
];

export const DIRECTION_DELTAS: Record<Direction, Coord> = {
  n: { x: 0, y: -1 },
  ne: { x: 1, y: -1 },
  e: { x: 1, y: 0 },
  se: { x: 1, y: 1 },
  s: { x: 0, y: 1 },
  sw: { x: -1, y: 1 },
  w: { x: -1, y: 0 },
  nw: { x: -1, y: -1 },
};

/** 지형 타일 종류 */
export type TileKind = 'wall' | 'floor' | 'stairs_exit';

/** 액터 종류 (Phase 0: 플레이어와 고블린) */
export type ActorKind = 'player' | 'goblin';

/** 액터 상태 */
export interface Actor {
  readonly id: string;
  readonly kind: ActorKind;
  readonly name: string;
  readonly pos: Coord;
  readonly hp: number;
  readonly maxHp: number;
  readonly attack: number;
  readonly defense: number;
  readonly fovRadius: number;
}

/** 던전 층 맵 구조 */
export interface DungeonMap {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly (readonly TileKind[])[];
  readonly startPos: Coord;
  readonly exitPos: Coord;
}

/** 게임 진행 상태 */
export type GameStatus = 'playing' | 'victory' | 'defeat';

/** 도메인 이벤트 (판별 가능한 유니온) */
export type GameEvent =
  | { readonly type: 'run_started'; readonly seed: string }
  | {
      readonly type: 'moved';
      readonly actorId: string;
      readonly from: Coord;
      readonly to: Coord;
    }
  | { readonly type: 'waited'; readonly actorId: string }
  | {
      readonly type: 'attacked';
      readonly attackerId: string;
      readonly attackerName: string;
      readonly targetId: string;
      readonly targetName: string;
      readonly damage: number;
      readonly targetHpAfter: number;
    }
  | {
      readonly type: 'actor_died';
      readonly actorId: string;
      readonly actorName: string;
      readonly byActorId: string;
    }
  | { readonly type: 'victory_escaped'; readonly turn: number }
  | { readonly type: 'defeat_slain'; readonly turn: number };

/** 플레이어 입력 액션 */
export type GameAction =
  | { readonly type: 'move'; readonly dir: Direction }
  | { readonly type: 'wait' }
  | { readonly type: 'use_exit' };

/** 명령 거부 사유 */
export type RejectionReason =
  | 'game_over'
  | 'out_of_bounds'
  | 'blocked_by_wall'
  | 'not_on_exit'
  | 'invalid_command';

/** 명령 거부 결과 (턴과 RNG를 소비하지 않음) */
export interface GameRejection {
  readonly ok: false;
  readonly reason: RejectionReason;
  readonly message: string;
}

/** 권위 있는 게임 상태 */
export interface GameState {
  readonly version: string;
  readonly seed: string;
  readonly rng: RngState;
  readonly turn: number;
  readonly status: GameStatus;
  readonly map: DungeonMap;
  readonly player: Actor;
  readonly enemies: readonly Actor[];
  readonly explored: readonly (readonly boolean[])[];
  readonly visible: readonly (readonly boolean[])[];
  readonly eventLog: readonly GameEvent[];
}

/** 상태 전이 결과 */
export type GameStepResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly events: readonly GameEvent[];
    }
  | GameRejection;

/** 두 좌표가 동일한지 비교합니다. */
export function sameCoord(a: Coord, b: Coord): boolean {
  return a.x === b.x && a.y === b.y;
}

/** 체비쇼프 거리(8방향 격자 거리)를 계산합니다. */
export function chebyshevDistance(a: Coord, b: Coord): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/** 좌표가 맵 범위 내인지 확인합니다. */
export function inBounds(map: Pick<DungeonMap, 'width' | 'height'>, pos: Coord): boolean {
  return pos.x >= 0 && pos.x < map.width && pos.y >= 0 && pos.y < map.height;
}

/** 주어진 방향만큼 이동한 좌표를 반환합니다. */
export function offsetCoord(pos: Coord, dir: Direction): Coord {
  const delta = DIRECTION_DELTAS[dir];
  return { x: pos.x + delta.x, y: pos.y + delta.y };
}
