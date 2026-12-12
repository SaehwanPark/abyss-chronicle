import { rayTile } from './aim.ts';
import type { ClockIntent } from '../application/experimentalClock.ts';
import type { View } from './crypt.ts';

export type Attack = Extract<ClockIntent, { targetId: string }>;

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
    // 몸통 좌우가 모두 벽에 가리면 자동 선택하지 않는다.
    const shift = 0.15 / distance;
    if (!rayTile(view, dx + dy * shift, dy - dx * shift) &&
        !rayTile(view, dx - dy * shift, dy + dx * shift)) return [];
    return [{ intent, enemy, alignment, distance }];
  }).sort((a, b) => b.alignment - a.alignment || a.distance - b.distance ||
    (a.enemy.id < b.enemy.id ? -1 : a.enemy.id > b.enemy.id ? 1 : 0))[0];
}
