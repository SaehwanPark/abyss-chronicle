import type { ContentPack } from '../content/schema.ts';
import { tickActorStatusesDetailed, tickSelectedCooldowns } from './tactics.ts';
import type { Actor, GameEvent } from './types.ts';

/** 균사 여왕의 재생은 상태 피해가 처리된 뒤 화상과 중독을 검사한다. */
export function queenRegeneration(actor: Actor) {
  if (actor.kind !== 'fungal_queen' || (actor.bossPhase ?? 1) < 2 || actor.hp <= 0) return undefined;
  return actor.statuses.some((status) => status.statusId === 'burning' || status.statusId === 'poisoned')
    ? 'suppressed' as const : 'active' as const;
}

export function regenerateFungalQueen(actor: Actor): Actor {
  if (queenRegeneration(actor) !== 'active') return actor;
  return { ...actor, hp: Math.min(actor.maxHp, actor.hp + 2) };
}

/** 재생은 상태 피해보다 먼저 적용되므로 치명적인 틱의 결과에도 영향을 준다. */
export function tickEnemyEffects(
  actor: Actor,
  content: ContentPack,
  statusIds: ReadonlySet<string>,
  cooldownIds: ReadonlySet<string>,
  effects: { readonly regenerate: boolean; readonly queenRegenerate: boolean; readonly stunImmunity: boolean },
): { readonly actor: Actor; readonly events: readonly GameEvent[] } {
  const cooled = tickSelectedCooldowns(actor, cooldownIds);
  const prepared = {
    ...cooled,
    hp: effects.regenerate && actor.eliteTrait === 'regenerating'
      ? Math.min(actor.maxHp, actor.hp + 1)
      : actor.hp,
  };
  const events: GameEvent[] = [];
  const outcome = tickActorStatusesDetailed(prepared, content, events, statusIds);
  let updated = outcome.actor;
  if (updated.hp > 0 && effects.queenRegenerate) updated = regenerateFungalQueen(updated);
  if (updated.hp > 0 && effects.stunImmunity && (updated.stunCooldown ?? 0) > 0) {
    updated = { ...updated, stunCooldown: Math.max(0, (updated.stunCooldown ?? 0) - 1) };
  }
  return { actor: updated, events };
}

/** 클래식은 모든 적 효과를 적 행동마다 한 번 처리한다. */
export function tickEnemyTurn(actor: Actor, content: ContentPack) {
  return tickEnemyEffects(
    actor,
    content,
    new Set(actor.statuses.map((status) => status.statusId)),
    new Set(Object.keys(actor.cooldowns)),
    { regenerate: true, queenRegenerate: false, stunImmunity: false },
  );
}
