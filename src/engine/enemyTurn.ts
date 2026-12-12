import type { ContentPack } from '../content/schema.ts';
import { tickActorStatusesDetailed, tickSelectedCooldowns } from './tactics.ts';
import type { Actor, GameEvent } from './types.ts';

/** 재생은 상태 피해보다 먼저 적용되므로 치명적인 틱의 결과에도 영향을 준다. */
export function tickEnemyEffects(
  actor: Actor,
  content: ContentPack,
  statusIds: ReadonlySet<string>,
  cooldownIds: ReadonlySet<string>,
  regenerate: boolean,
): { readonly actor: Actor; readonly events: readonly GameEvent[] } {
  const cooled = tickSelectedCooldowns(actor, cooldownIds);
  const prepared = {
    ...cooled,
    hp: regenerate && actor.eliteTrait === 'regenerating'
      ? Math.min(actor.maxHp, actor.hp + 1)
      : actor.hp,
  };
  const events: GameEvent[] = [];
  const outcome = tickActorStatusesDetailed(prepared, content, events, statusIds);
  return { actor: outcome.actor, events };
}

/** 클래식은 모든 적 효과를 적 행동마다 한 번 처리한다. */
export function tickEnemyTurn(actor: Actor, content: ContentPack) {
  return tickEnemyEffects(
    actor,
    content,
    new Set(actor.statuses.map((status) => status.statusId)),
    new Set(Object.keys(actor.cooldowns)),
    true,
  );
}
