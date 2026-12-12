import { expect, it } from 'vitest';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import {
  advanceExperimentalClock, createExperimentalClock, observeExperimentalClock, steer,
  type ExperimentalClockState,
} from '../src/application/experimentalClock.ts';
import { fits } from '../src/application/motion.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { makeEnemy, makeOpenArena } from './fixtures/openArena.ts';

const content = getNodeContentPack();
const game = createNewRun('travel-1', content, undefined, 'deep_gauntlet', 'warrior');
const center = { x: 5, y: 4 };

function advance(state: ExperimentalClockState, to: number) {
  const result = advanceExperimentalClock(state, to, content);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

it('연속 이동은 방향 전환과 정지 시각이 같으면 시계 분할에 무관하다', () => {
  const initial = createExperimentalClock(makeOpenArena(game, center, []));
  const commands = [
    { command: 'steer', at: 0, yaw: Math.PI / 2 },
    { command: 'steer', at: 173, yaw: 0 },
    { command: 'steer', at: 321, yaw: null },
    { command: 'advance', at: 460 },
  ];
  const replay = replayClock(initial, clockTrace.parse(commands), content);
  if (!replay.ok) throw new Error(replay.reason);
  const view = observeExperimentalClock(replay.state, content).observation;
  expect(view.position.x).toBeCloseTo(5 + 17 / 30);
  expect(view.position.y).toBeCloseTo(3.5);
  const split = Array.from({ length: 27 }, (_, i) => ({ command: 'advance', at: i * 17 }));
  expect(replayClock(initial, clockTrace.parse([...commands, ...split].sort((a, b) => a.at - b.at)), content)).toEqual(replay);
});

it('벽·모서리와 적을 통과하지 않고 벽을 따라 전진한다', () => {
  const arena = makeOpenArena(game, center, [makeEnemy('near', 4, 4)], { x: 6, y: 4 });
  const state = createExperimentalClock(arena);
  expect(fits(arena, { x: 5.35, y: 3.35 })).toBe(false);
  expect(fits(arena, { x: 5.3, y: 3.3 })).toBe(true);
  expect(advance(steer(state, Math.PI / 2), 500).position?.x).toBeLessThanOrEqual(5.25);
  expect(advance(steer(state, -Math.PI / 2), 500).position?.x).toBeGreaterThanOrEqual(4.5);
  const slide = advance(steer(state, Math.PI / 4), 240);
  expect(slide.position?.y).toBeLessThan(3.5);
  expect(slide.position?.x).toBeLessThanOrEqual(5.25);
});

it('소수 좌표는 저장하지만 이동 입력은 재개하지 않으며 칸과 다른 좌표는 거부한다', () => {
  const moving = advance(steer(createExperimentalClock(game), -Math.PI / 4), 110);
  const save = encodeAdventure(moving, 0, 0);
  const restored = decodeAdventure(save, content);
  expect(restored?.state.position?.x).toBeCloseTo(20 - Math.SQRT1_2 * 11 / 30);
  expect(restored?.state.steering).toBeUndefined();
  expect(decodeAdventure(encodeAdventure({ ...moving, position: center }, 0, 0), content)).toBeUndefined();
  const old = decodeAdventure(encodeAdventure({ ...createExperimentalClock(game), rules: 2 }, 0, 0), content);
  expect(old?.state.rules).toBe(2);
  expect(clockTrace.safeParse([{ at: 0, command: 'steer', yaw: Infinity }]).success).toBe(false);
});
