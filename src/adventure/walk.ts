import type { Coord } from '../engine/types.ts';
import type { View } from './crypt.ts';
import { stepMs } from '../application/experimentalClock.ts';

interface Walk {
  readonly from: Coord;
  readonly to: Coord;
  readonly start: number;
  readonly duration: number;
}
export type Walks = ReadonlyMap<string, Walk>;

/** 표시 시각(ms)에 확정된 두 칸 사이만 보간한다. */
export function position(walk: Walk, now: number) {
  const t = Math.min(1, Math.max(0, (now - walk.start) / walk.duration));
  return {
    x: walk.from.x + (walk.to.x - walk.from.x) * t,
    y: walk.from.y + (walk.to.y - walk.from.y) * t,
    t,
  };
}

/** 연속 관찰된 인접 이동만 유지한다. 시야 재진입과 순간 이동은 즉시 표시한다. */
export function trackWalks(before: View, after: View, walks: Walks, now: number): Walks {
  const next = new Map<string, Walk>();
  if (before.currentFloor !== after.currentFloor) return next;
  const previous = new Map([before.player, ...before.visibleEnemies].map(a => [a.id, a.pos]));
  for (const { id, pos } of [after.player, ...after.visibleEnemies]) {
    const old = previous.get(id);
    if (!old) continue;
    const distance = Math.max(Math.abs(pos.x - old.x), Math.abs(pos.y - old.y));
    const active = walks.get(id);
    const player = id === after.player.id;
    if (distance === 1 && (player || after.visible[old.y]?.[old.x])) {
      const from = active ? position(active, now) : old;
      next.set(id, { from, to: pos, start: now, duration: player ? stepMs.player : stepMs.enemy });
    } else if (!distance && active && now < active.start + active.duration &&
      (player || after.visible[Math.round(active.from.y)]?.[Math.round(active.from.x)])) {
      next.set(id, active);
    }
  }
  return next;
}
