import type { ContentPack } from '../content/schema.ts';
import { tickActorStatusesDetailed } from './tactics.ts';
import type { Actor, GameEvent } from './types.ts';

/** 재생은 상태 피해보다 먼저 적용되므로 치명적인 틱의 결과에도 영향을 준다. */
export function tickEnemyTurn(actor: Actor, content: ContentPack): {
  readonly actor: Actor;
  readonly events: readonly GameEvent[];
} {
  const cooldowns: Record<string, number> = {};
  for (const [skillId, remaining] of Object.entries(actor.cooldowns)) {
    if (remaining > 1) cooldowns[skillId] = remaining - 1;
  }
  const prepared = {
    ...actor,
    hp: actor.eliteTrait === 'regenerating' ? Math.min(actor.maxHp, actor.hp + 1) : actor.hp,
    cooldowns,
  };
  const events: GameEvent[] = [];
  const outcome = tickActorStatusesDetailed(prepared, content, events);
  return { actor: outcome.actor, events };
}
