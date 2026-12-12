import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { advanceExperimentalClock, createExperimentalClock, observeExperimentalClock, submitClockIntent } from '../src/application/experimentalClock.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { pickTarget } from '../src/adventure/target.ts';

const pack = getNodeContentPack();
const start = (hero: string) => createExperimentalClock(createNewRun('crypt-1728', pack, undefined, 'deep_gauntlet', hero));
const targetId = 'f1-goblin_archer-3';
const firebolt = { kind: 'skill', skillId: 'firebolt', targetId } as const;

function advance(state: ReturnType<typeof start>, at: number) {
  const result = advanceExperimentalClock(state, at, pack);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it.each([
  { hero: 'pyromancer', intent: firebolt, ready: 700, mana: 4 },
  { hero: 'ranger', intent: { kind: 'shoot', targetId } as const, ready: 800, mana: 0 },
])('$hero 공개 대상을 고정하고 300ms에만 피해와 비용을 반영한다', ({ hero, intent, ready, mana }) => {
  const state = start(hero);
  const view = observeExperimentalClock(state, pack).observation;
  expect(pickTarget(view, 0, intent.kind, 'firebolt')?.intent).toEqual(intent);
  expect(pickTarget(view, -Math.PI / 2, intent.kind, 'firebolt')).toBeUndefined();
  const result = replayClock(state, clockTrace.parse([{ at: 0, command: 'submit', intent }]), pack);
  if (!result.ok) throw new Error(result.reason);
  expect(advance(result.state, 299).game).toEqual(state.game);
  const hit = advance(result.state, 300);
  expect(hit.playerReadyAt).toBe(ready);
  expect(hit.game.player.mana).toBe(view.player.mana - mana);
  expect(hit.publicEvents).toContainEqual(expect.objectContaining({ type: 'attacked', targetId, attackerId: 'player' }));
  expect(submitClockIntent(advance(hit, ready - 1), intent, pack)).toEqual({ ok: false, reason: 'busy' });
  if (intent.kind === 'skill') {
    expect(hit.game.player.cooldowns.firebolt).toBe(2);
    expect(advance(hit, 1499).game.player.cooldowns.firebolt).toBe(1);
    expect(advance(hit, 1500).game.player.cooldowns.firebolt ?? 0).toBe(0);
  }
});

it('준비 중 시야를 벗어나면 비용·대체 공격 없이 회복하며 숨은 ID는 처음부터 거부한다', () => {
  const state = start('pyromancer');
  const hidden = { ...state.game, visible: state.game.visible.map(row => row.map(() => false)) };
  expect(submitClockIntent({ ...state, game: hidden }, firebolt, pack)).toEqual({ ok: false, reason: 'no_target' });
  const result = submitClockIntent(state, firebolt, pack);
  if (!result.ok) throw new Error(result.reason);
  const miss = advance({ ...result.state, game: hidden }, 300);
  expect(miss.lastRangedOutcome).toEqual({ outcome: 'miss', timeMs: 300 });
  expect(miss.playerReadyAt).toBe(700);
  expect(miss.game.player).toEqual(state.game.player);
  expect(miss.game.rng).toEqual(state.game.rng);
});

it('공개 관찰에 있어도 맞닿은 벽 모서리에 가린 적은 자동 조준하지 않는다', () => {
  const game = createNewRun('crypt-67', pack, undefined, 'deep_gauntlet', 'pyromancer');
  const view = observeExperimentalClock(createExperimentalClock(game), pack).observation;
  expect(view.rangedChoices).toContainEqual(firebolt);
  expect(pickTarget(view, Math.PI / 4, 'skill', 'firebolt')).toBeUndefined();
});
