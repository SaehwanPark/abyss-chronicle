import { z } from 'zod';
import type { ContentPack } from '../content/schema.ts';
import {
  advanceExperimentalClock, cancelClockIntent, claimExperimentalReward,
  queueClockIntent, setExperimentalPaused, submitClockIntent, type ExperimentalClockState,
} from './experimentalClock.ts';

const intent = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(['ascend', 'descend', 'pickup', 'use_exit']) }),
  z.strictObject({ kind: z.literal('move'), dir: z.enum(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']) }),
  z.strictObject({ kind: z.enum(['melee', 'shoot']), targetId: z.string().min(1).max(256) }),
  z.strictObject({ kind: z.literal('cast'), skillId: z.string().min(1).max(128),
    target: z.strictObject({ x: z.number().int().nonnegative(), y: z.number().int().nonnegative() }) }),
  z.strictObject({ kind: z.literal('self'), skillId: z.string().min(1).max(128) }),
  z.strictObject({ kind: z.literal('skill'), targetId: z.string().min(1).max(256), skillId: z.string().min(1).max(128) }),
]);
const at = z.number().int().nonnegative();
export const clockInput = z.discriminatedUnion('command', [
  z.strictObject({ at, command: z.literal('submit'), intent }),
  z.strictObject({ at, command: z.literal('queue'), intent }),
  z.strictObject({ at, command: z.literal('claim'), index: z.number().int().nonnegative() }),
  z.strictObject({ at, command: z.enum(['pause', 'resume', 'cancel', 'advance']) }),
]);
export const clockTrace = z.array(clockInput).max(4096);

/** 입력 순서가 동률을 결정한다. 정지된 시각을 건너뛴 명령은 앞당겨 실행하지 않는다. */
export function replayClock(initial: ExperimentalClockState, inputs: readonly z.infer<typeof clockInput>[], content: ContentPack) {
  let state = initial;
  for (const [index, input] of inputs.entries()) {
    const advanced = advanceExperimentalClock(state, input.at, content);
    if (!advanced.ok) return { ok: false, index, reason: advanced.reason } as const;
    state = advanced.state;
    if (state.timeMs !== input.at) return { ok: false, index, reason: 'clock_stopped' } as const;
    switch (input.command) {
      case 'advance':
        break;
      case 'pause':
      case 'resume':
        state = setExperimentalPaused(state, input.command === 'pause');
        break;
      case 'cancel':
        state = cancelClockIntent(state);
        break;
      case 'claim':
      case 'queue':
      case 'submit': {
        const result = input.command === 'claim' ? claimExperimentalReward(state, input.index, content)
          : input.command === 'queue' ? queueClockIntent(state, input.intent, content)
          : submitClockIntent(state, input.intent, content);
        if (!result.ok) return { ok: false, index, reason: result.reason } as const;
        state = result.state;
        break;
      }
    }
  }
  return { ok: true, state } as const;
}
