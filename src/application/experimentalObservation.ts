import type { GameEvent, GameState } from '../engine/types.ts';
import { getCurrentFloorState } from '../engine/step.ts';

function visibleIds(game: GameState): readonly string[] {
  return getCurrentFloorState(game).enemies
    .filter((enemy) => enemy.hp > 0 && Boolean(game.visible[enemy.pos.y]?.[enemy.pos.x]))
    .map((enemy) => enemy.id);
}

/** 사건 발생 시점의 가시성만 사용해 숨은 액터의 식별자를 제거한다. */
export function publicExperimentalEvents(
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
): readonly GameEvent[] {
  const known = new Set([before.player.id, ...visibleIds(before), ...visibleIds(after)]);
  const publicEvents: GameEvent[] = [];
  for (const event of events) {
    if (event.type === 'moved' && event.actorId !== before.player.id) continue;
    if ('itemId' in event) continue;
    if (event.type === 'attacked') {
      if (!known.has(event.targetId)) continue;
      if (!known.has(event.attackerId)) {
        publicEvents.push({ ...event, attackerId: 'unknown', attackerName: '알 수 없는 적' });
      } else {
        publicEvents.push(event);
      }
      continue;
    }
    if ('targetId' in event && !known.has(event.targetId)) continue;
    if ('actorId' in event && !known.has(event.actorId)) continue;
    if (event.type === 'actor_died') {
      const allowed = known.has(event.byActorId) || ['status', 'terrain', 'hazard', 'unknown'].includes(event.byActorId);
      publicEvents.push(allowed ? event : { ...event, byActorId: 'unknown' });
      continue;
    }
    if (event.type === 'boss_reward_offered' && !known.has(event.bossId)) {
      publicEvents.push({ ...event, bossId: 'unknown', bossName: '알 수 없는 보스' });
      continue;
    }
    if (event.type === 'boss_reward_converted' && !known.has(event.bossId)) {
      publicEvents.push({ ...event, bossId: 'unknown' });
      continue;
    }
    if ('bossId' in event && !known.has(event.bossId)) continue;
    publicEvents.push(event);
  }
  return publicEvents;
}
