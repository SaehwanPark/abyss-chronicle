import type { ContentPack } from '../content/schema.ts';
import { tickActorStatusesDetailed, tickCooldownsAndResources } from './tactics.ts';
import type { Actor, DeathCause, GameEvent } from './types.ts';

/** 클래식 턴의 상태 피해는 재생보다 먼저 적용되며, 치명적이어도 자원을 갱신한다. */
export function tickPlayerTurn(actor: Actor, content: ContentPack): {
  readonly actor: Actor;
  readonly events: readonly GameEvent[];
  readonly lethalCause?: DeathCause | undefined;
} {
  const events: GameEvent[] = [];
  const outcome = tickActorStatusesDetailed(actor, content, events);
  return {
    actor: tickCooldownsAndResources(outcome.actor),
    events,
    lethalCause: outcome.lethalCause,
  };
}
