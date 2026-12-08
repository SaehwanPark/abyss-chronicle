import type { Coord, DungeonMap } from './types.ts';
import { inBounds } from './types.ts';

/** 타일이 시야를 차단하는지 확인합니다. */
function isOpaque(map: DungeonMap, pos: Coord): boolean {
  if (!inBounds(map, pos)) {
    return true;
  }
  return map.tiles[pos.y]?.[pos.x] === 'wall';
}

/**
 * 두 좌표 사이의 Bresenham 직선 경로 좌표를 반환합니다 (시작점 제외, 목표점 포함).
 */
export function getLineCoords(origin: Coord, target: Coord): readonly Coord[] {
  const coords: Coord[] = [];
  let x0 = origin.x;
  let y0 = origin.y;
  const x1 = target.x;
  const y1 = target.y;

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (x0 !== x1 || y0 !== y1) {
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
    coords.push({ x: x0, y: y0 });
  }
  return coords;
}

/**
 * 두 좌표 사이의 시선(Line of Sight)이 열려 있는지 Bresenham 알고리즘으로 검사합니다.
 * 목표 타일 자체는 벽이더라도 볼 수 있도록(벽 자체는 시야에 포함) 마지막 타일 전까지만 불투명 여부를 검사합니다.
 */
export function hasLineOfSight(map: DungeonMap, origin: Coord, target: Coord): boolean {
  const line = getLineCoords(origin, target);
  for (let i = 0; i < line.length - 1; i += 1) {
    if (isOpaque(map, line[i]!)) {
      return false;
    }
  }
  return true;
}

/**
 * 주어진 원점과 반경에 대한 시야(FOV) 2차원 배열을 계산합니다.
 * 유클리드 거리 <= radius + 0.5 및 LOS 조건을 사용합니다.
 */
export function computeFov(
  map: DungeonMap,
  origin: Coord,
  radius: number,
): boolean[][] {
  const visible: boolean[][] = Array.from({ length: map.height }, () =>
    Array.from({ length: map.width }, () => false),
  );

  const minX = Math.max(0, origin.x - radius);
  const maxX = Math.min(map.width - 1, origin.x + radius);
  const minY = Math.max(0, origin.y - radius);
  const maxY = Math.min(map.height - 1, origin.y + radius);
  const rSq = (radius + 0.5) * (radius + 0.5);

  for (let y = minY; y <= maxY; y += 1) {
    const row = visible[y];
    if (!row) continue;
    for (let x = minX; x <= maxX; x += 1) {
      const dx = x - origin.x;
      const dy = y - origin.y;
      if (dx * dx + dy * dy <= rSq && hasLineOfSight(map, origin, { x, y })) {
        row[x] = true;
      }
    }
  }

  return visible;
}

/** 기존 탐색 상태와 현재 시야를 병합하여 새로운 탐색 배열을 반환합니다. */
export function mergeExplored(
  explored: readonly (readonly boolean[])[],
  visible: readonly (readonly boolean[])[],
): boolean[][] {
  return explored.map((row, y) =>
    row.map((wasExplored, x) => wasExplored || Boolean(visible[y]?.[x])),
  );
}
