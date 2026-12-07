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
export type TileKind =
  | 'wall'
  | 'floor'
  | 'stairs_down'
  | 'stairs_up'
  | 'stairs_exit';

/** 아이템 분류 */
export type ItemKind = 'consumable' | 'weapon' | 'armor';

/** 아이템 인스턴스 */
export interface ItemInstance {
  readonly id: string;
  readonly defId: string;
  readonly name: string;
  readonly kind: ItemKind;
  readonly healAmount?: number | undefined;
  readonly attackBonus?: number | undefined;
  readonly defenseBonus?: number | undefined;
  readonly description: string;
}

/** 바닥에 놓인 아이템 */
export interface GroundItem {
  readonly item: ItemInstance;
  readonly pos: Coord;
}

/** 액터 종류 */
export type ActorKind = 'player' | 'goblin' | 'orc' | 'skeleton';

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
  readonly level: number;
  readonly xp: number;
  readonly nextLevelXp: number;
  readonly xpValue?: number | undefined;
  readonly lastSeenPlayerPos?: Coord | undefined;
  readonly inventory: readonly ItemInstance[];
  readonly equippedWeapon: ItemInstance | null;
  readonly equippedArmor: ItemInstance | null;
}

/** 던전 층 맵 구조 */
export interface DungeonMap {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly (readonly TileKind[])[];
  readonly startPos: Coord;
  readonly stairsUpPos?: Coord | undefined;
  readonly stairsDownPos?: Coord | undefined;
  readonly exitPos?: Coord | undefined;
}

/** 층별 상태 */
export interface FloorState {
  readonly depth: number;
  readonly map: DungeonMap;
  readonly enemies: readonly Actor[];
  readonly groundItems: readonly GroundItem[];
  readonly explored: readonly (readonly boolean[])[];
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
      readonly type: 'rested';
      readonly actorId: string;
      readonly healed: number;
    }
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
  | {
      readonly type: 'xp_gained';
      readonly amount: number;
      readonly totalXp: number;
    }
  | {
      readonly type: 'leveled_up';
      readonly newLevel: number;
      readonly maxHpBonus: number;
      readonly attackBonus: number;
    }
  | {
      readonly type: 'floor_changed';
      readonly fromFloor: number;
      readonly toFloor: number;
    }
  | {
      readonly type: 'item_picked_up';
      readonly itemId: string;
      readonly itemName: string;
    }
  | {
      readonly type: 'item_used';
      readonly itemId: string;
      readonly itemName: string;
      readonly healed: number;
    }
  | {
      readonly type: 'item_equipped';
      readonly itemId: string;
      readonly itemName: string;
      readonly slot: 'weapon' | 'armor';
    }
  | {
      readonly type: 'item_dropped';
      readonly itemId: string;
      readonly itemName: string;
    }
  | { readonly type: 'victory_escaped'; readonly turn: number }
  | { readonly type: 'defeat_slain'; readonly turn: number };

/** 플레이어 입력 액션 */
export type GameAction =
  | { readonly type: 'move'; readonly dir: Direction }
  | { readonly type: 'wait' }
  | { readonly type: 'rest_turn' }
  | { readonly type: 'use_exit' }
  | { readonly type: 'descend' }
  | { readonly type: 'ascend' }
  | { readonly type: 'pickup' }
  | { readonly type: 'use_item'; readonly itemId: string }
  | { readonly type: 'equip_item'; readonly itemId: string }
  | { readonly type: 'drop_item'; readonly itemId: string };

/** 명령 거부 사유 */
export type RejectionReason =
  | 'game_over'
  | 'out_of_bounds'
  | 'blocked_by_wall'
  | 'not_on_exit'
  | 'no_stairs'
  | 'no_item_here'
  | 'inventory_full'
  | 'item_not_found'
  | 'item_not_usable'
  | 'item_not_equippable'
  | 'cannot_rest_in_danger'
  | 'already_full_hp'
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
  readonly schemaVersion: number;
  readonly seed: string;
  readonly rng: RngState;
  readonly turn: number;
  readonly status: GameStatus;
  readonly totalFloors: number;
  readonly currentFloor: number;
  readonly floors: readonly FloorState[];
  readonly player: Actor;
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
export function inBounds(
  map: Pick<DungeonMap, 'width' | 'height'>,
  pos: Coord,
): boolean {
  return pos.x >= 0 && pos.x < map.width && pos.y >= 0 && pos.y < map.height;
}

/** 주어진 방향만큼 이동한 좌표를 반환합니다. */
export function offsetCoord(pos: Coord, dir: Direction): Coord {
  const delta = DIRECTION_DELTAS[dir];
  return { x: pos.x + delta.x, y: pos.y + delta.y };
}
