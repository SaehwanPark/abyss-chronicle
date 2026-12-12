import type { ClockIntent } from '../application/experimentalClock.ts';
import type { View } from './crypt.ts';

export type Attack = Extract<ClockIntent, { targetId: string }>;

/**
 * 타일 중심선이 모서리를 스치면 클래식 시야에서 보이는 적도 두 벽 사이에 가려질 수 있다.
 * 적 몸통의 좌우로 향하는 두 광선 중 하나라도 공개된 빈 공간을 통과해야 자동 선택한다.
 */
function clearRay(view: View, dx: number, dy: number): boolean {
  let { x, y } = view.player.pos;
  const stepX = Math.sign(dx), stepY = Math.sign(dy);
  const tx = 1 / Math.abs(dx), ty = 1 / Math.abs(dy);
  let nextX = tx / 2, nextY = ty / 2;
  while (Math.min(nextX, nextY) < 1) {
    if (nextX <= nextY) {
      x += stepX;
      nextX += tx;
    } else {
      y += stepY;
      nextY += ty;
    }
    const tile = view.tiles[y]?.[x];
    if (!tile || tile === 'wall' || tile === 'unknown') return false;
  }
  return true;
}

/** 화면 가장자리의 인접 대각선까지 보조한다. 동점은 거리와 ID 순으로 정한다. */
export function pickTarget(view: View, yaw: number, kind: Attack['kind'], skillId?: string) {
  const candidates: Attack[] = kind === 'melee'
    ? view.meleeTargets.map(targetId => ({ kind, targetId }))
    : view.rangedChoices.filter(choice => choice.kind === kind && (choice.kind !== 'skill' || choice.skillId === skillId));
  const origin = view.player.pos;
  return candidates.flatMap(intent => {
    const enemy = view.visibleEnemies.find(e => e.id === intent.targetId);
    if (!enemy) return [];
    const dx = enemy.pos.x - origin.x, dy = enemy.pos.y - origin.y;
    const distance = Math.hypot(dx, dy);
    const alignment = (dx * Math.sin(yaw) - dy * Math.cos(yaw)) / distance;
    if (alignment < Math.SQRT1_2 - 1e-9) return [];
    const shift = 0.15 / distance;
    if (!clearRay(view, dx + dy * shift, dy - dx * shift) &&
        !clearRay(view, dx - dy * shift, dy + dx * shift)) return [];
    return [{ intent, enemy, alignment, distance }];
  }).sort((a, b) => b.alignment - a.alignment || a.distance - b.distance ||
    (a.enemy.id < b.enemy.id ? -1 : a.enemy.id > b.enemy.id ? 1 : 0))[0];
}
