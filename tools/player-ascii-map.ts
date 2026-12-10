import type { PlayerObservation } from '../src/application/session.ts';
import type { Coord } from '../src/engine/types.ts';

function coordKey({ x, y }: Coord): string {
  return `${x},${y}`;
}

/** CLI와 MCP의 장비 기호를 보존하면서 공개 좌표를 같은 순서로 투영한다. */
export function renderPlayerAsciiMap(
  observation: PlayerObservation,
  equipmentGlyph: '!' | '/',
): string {
  const player = coordKey(observation.player.pos);
  const enemies = new Set(observation.visibleEnemies.map((enemy) => coordKey(enemy.pos)));
  const items = new Map<string, '!' | '/'>();
  for (const ground of observation.visibleGroundItems) {
    const key = coordKey(ground.pos);
    if (!items.has(key)) {
      items.set(key, ground.item.kind === 'consumable' ? '!' : equipmentGlyph);
    }
  }

  return observation.tiles.map((row, y) =>
    row.map((tile, x) => {
      const key = coordKey({ x, y });
      if (key === player) return '@';
      if (enemies.has(key)) return 'g';
      const item = items.get(key);
      if (item !== undefined) return item;
      if (tile === 'unknown') return ' ';
      if (tile === 'wall') return '#';
      if (tile === 'stairs_exit' || tile === 'stairs_down') return '>';
      if (tile === 'stairs_up') return '<';
      return observation.visible[y]?.[x] ? '.' : ',';
    }).join(''),
  ).join('\n');
}
