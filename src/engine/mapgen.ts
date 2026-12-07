import {
  ENEMY_TEMPLATES,
  rollEnemyKindForDepth,
  rollItemForDepth,
} from './items.ts';
import type { RngState } from './rng.ts';
import { nextInt } from './rng.ts';
import type {
  Actor,
  Coord,
  DungeonMap,
  GroundItem,
  TileKind,
} from './types.ts';
import { DIRECTION_DELTAS, DIRECTIONS, sameCoord } from './types.ts';

interface Room {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly center: Coord;
}

function roomsOverlap(a: Room, b: Room, padding: number): boolean {
  return (
    a.x - padding < b.x + b.w &&
    a.x + a.w + padding > b.x &&
    a.y - padding < b.y + b.h &&
    a.y + a.h + padding > b.y
  );
}

function carveRoom(tiles: TileKind[][], room: Room): void {
  for (let y = room.y; y < room.y + room.h; y += 1) {
    const row = tiles[y];
    if (!row) continue;
    for (let x = room.x; x < room.x + room.w; x += 1) {
      row[x] = 'floor';
    }
  }
}

function carveHorizontal(
  tiles: TileKind[][],
  x1: number,
  x2: number,
  y: number,
): void {
  const start = Math.min(x1, x2);
  const end = Math.max(x1, x2);
  const row = tiles[y];
  if (!row) return;
  for (let x = start; x <= end; x += 1) {
    row[x] = 'floor';
  }
}

function carveVertical(
  tiles: TileKind[][],
  y1: number,
  y2: number,
  x: number,
): void {
  const start = Math.min(y1, y2);
  const end = Math.max(y1, y2);
  for (let y = start; y <= end; y += 1) {
    const row = tiles[y];
    if (row) {
      row[x] = 'floor';
    }
  }
}

/** BFS로 시작 위치에서 도달 가능한 모든 바닥 타일과 최단 거리를 계산합니다. */
function computeReachableDistances(
  tiles: readonly (readonly TileKind[])[],
  start: Coord,
): Map<string, { pos: Coord; dist: number }> {
  const height = tiles.length;
  const width = tiles[0]?.length ?? 0;
  const visited = new Map<string, { pos: Coord; dist: number }>();
  const queue: Array<{ pos: Coord; dist: number }> = [{ pos: start, dist: 0 }];
  visited.set(`${start.x},${start.y}`, { pos: start, dist: 0 });

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;

    for (const dir of DIRECTIONS) {
      const delta = DIRECTION_DELTAS[dir];
      const nx = current.pos.x + delta.x;
      const ny = current.pos.y + delta.y;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const tile = tiles[ny]?.[nx];
      if (!tile || tile === 'wall') continue;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      const entry = { pos: { x: nx, y: ny }, dist: current.dist + 1 };
      visited.set(key, entry);
      queue.push(entry);
    }
  }

  return visited;
}

export interface GeneratedFloor {
  readonly map: DungeonMap;
  readonly enemies: readonly Actor[];
  readonly groundItems: readonly GroundItem[];
  readonly nextRng: RngState;
}

/**
 * 시드 기반 RNG를 사용하여 지정된 깊이(depth)의 던전 층을 생성합니다.
 * 시작 위치에서 하강/탈출 계단까지 항상 도달 가능하도록 보장합니다.
 */
export function generateFloor(
  initialRng: RngState,
  depth = 1,
  totalFloors = 3,
  width = 32,
  height = 22,
): GeneratedFloor {
  let rng = initialRng;
  const tiles: TileKind[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => 'wall' as TileKind),
  );

  const rooms: Room[] = [];
  const maxAttempts = 45;
  const targetRooms = 7;

  for (
    let attempt = 0;
    attempt < maxAttempts && rooms.length < targetRooms;
    attempt += 1
  ) {
    const wRes = nextInt(rng, 4, 7);
    rng = wRes.next;
    const hRes = nextInt(rng, 4, 6);
    rng = hRes.next;
    const xRes = nextInt(rng, 1, width - wRes.value - 2);
    rng = xRes.next;
    const yRes = nextInt(rng, 1, height - hRes.value - 2);
    rng = yRes.next;

    const candidate: Room = {
      x: xRes.value,
      y: yRes.value,
      w: wRes.value,
      h: hRes.value,
      center: {
        x: Math.floor(xRes.value + wRes.value / 2),
        y: Math.floor(yRes.value + hRes.value / 2),
      },
    };

    if (rooms.some((r) => roomsOverlap(r, candidate, 1))) {
      continue;
    }

    carveRoom(tiles, candidate);
    const prev = rooms[rooms.length - 1];
    if (prev) {
      const horizFirst = nextInt(rng, 0, 1);
      rng = horizFirst.next;
      if (horizFirst.value === 0) {
        carveHorizontal(tiles, prev.center.x, candidate.center.x, prev.center.y);
        carveVertical(tiles, prev.center.y, candidate.center.y, candidate.center.x);
      } else {
        carveVertical(tiles, prev.center.y, candidate.center.y, prev.center.x);
        carveHorizontal(tiles, prev.center.x, candidate.center.x, candidate.center.y);
      }
    }
    rooms.push(candidate);
  }

  if (rooms.length === 0) {
    const fallbackRoom: Room = {
      x: 2,
      y: 2,
      w: 8,
      h: 6,
      center: { x: 6, y: 5 },
    };
    carveRoom(tiles, fallbackRoom);
    rooms.push(fallbackRoom);
  }

  const startRoom = rooms[0]!;
  const startPos = startRoom.center;

  let stairsUpPos: Coord | undefined;
  if (depth > 1) {
    stairsUpPos = startPos;
    const startRow = tiles[startPos.y];
    if (startRow) {
      startRow[startPos.x] = 'stairs_up';
    }
  }

  const reachable = computeReachableDistances(tiles, startPos);
  let targetPos: Coord = startPos;
  let maxDist = -1;
  for (const entry of reachable.values()) {
    if (entry.dist > maxDist) {
      maxDist = entry.dist;
      targetPos = entry.pos;
    }
  }

  let stairsDownPos: Coord | undefined;
  let exitPos: Coord | undefined;
  const targetRow = tiles[targetPos.y];
  if (depth < totalFloors) {
    stairsDownPos = targetPos;
    if (targetRow) {
      targetRow[targetPos.x] = 'stairs_down';
    }
  } else {
    exitPos = targetPos;
    if (targetRow) {
      targetRow[targetPos.x] = 'stairs_exit';
    }
  }

  // 적 스폰 (층 깊이에 따라 4~5마리)
  const enemies: Actor[] = [];
  const maxEnemies = Math.min(3 + depth, 6);
  for (let i = 1; i < rooms.length && enemies.length < maxEnemies; i += 1) {
    const room = rooms[i];
    if (!room) continue;
    const spawnPos = room.center;
    if (sameCoord(spawnPos, startPos) || sameCoord(spawnPos, targetPos)) {
      continue;
    }
    const rolled = rollEnemyKindForDepth(rng, depth);
    rng = rolled.nextRng;
    const tmpl = ENEMY_TEMPLATES[rolled.kind];
    const index = enemies.length + 1;
    enemies.push({
      id: `f${depth}-${tmpl.kind}-${index}`,
      kind: tmpl.kind,
      name: `${tmpl.name} #${index}`,
      pos: spawnPos,
      hp: tmpl.maxHp,
      maxHp: tmpl.maxHp,
      attack: tmpl.attack,
      defense: tmpl.defense,
      fovRadius: tmpl.fovRadius,
      level: depth,
      xp: 0,
      nextLevelXp: 0,
      xpValue: tmpl.xpValue,
      inventory: [],
      equippedWeapon: null,
      equippedArmor: null,
    });
  }

  // 아이템 스폰 (각 층에 2~3개)
  const groundItems: GroundItem[] = [];
  const maxItems = 3;
  for (let i = 1; i < rooms.length && groundItems.length < maxItems; i += 1) {
    const room = rooms[i];
    if (!room) continue;
    const pos: Coord = { x: room.x + 1, y: room.y + 1 };
    if (
      sameCoord(pos, startPos) ||
      sameCoord(pos, targetPos) ||
      enemies.some((e) => sameCoord(e.pos, pos))
    ) {
      continue;
    }
    const rolledItem = rollItemForDepth(
      rng,
      depth,
      `f${depth}-item-${groundItems.length + 1}`,
    );
    rng = rolledItem.nextRng;
    groundItems.push({ item: rolledItem.item, pos });
  }

  return {
    map: {
      width,
      height,
      tiles,
      startPos,
      stairsUpPos,
      stairsDownPos,
      exitPos,
    },
    enemies,
    groundItems,
    nextRng: rng,
  };
}
