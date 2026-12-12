import { execFileSync, spawnSync } from 'node:child_process';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  advanceExperimentalClock,
  createExperimentalClock,
  observeExperimentalClock,
  setExperimentalPaused,
  submitExperimentalMove,
} from '../src/application/experimentalClock.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/index.ts';

const content = getNodeContentPack();

function arena() {
  const state = createNewRun('v2-clock-arena', content, 1, 'crypt_relic', 'warrior');
  const floor = getCurrentFloorState(state);
  const template = floor.enemies[0];
  if (!template) throw new Error('조우에 적이 필요합니다');
  const tiles = floor.map.tiles.map((row) => [...row]);
  for (let y = 3; y <= 8; y += 1) {
    const row = tiles[y];
    if (!row) throw new Error('조우 공간이 필요합니다');
    for (let x = 3; x <= 8; x += 1) row[x] = 'floor';
  }
  return {
    ...state,
    player: { ...state.player, pos: { x: 5, y: 5 }, hp: 100, maxHp: 100 },
    floors: [{ ...floor, map: { ...floor.map, tiles }, enemies: [
      { ...template, id: 'a', kind: 'skeleton', pos: { x: 5, y: 6 }, attack: 5, fovRadius: 8, statuses: [], cooldowns: {} },
    ] }],
  };
}

function advance(state: ReturnType<typeof createExperimentalClock>, target: number) {
  const result = advanceExperimentalClock(state, target, content);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe('실험용 독립 가상 시계', () => {
  it('실험 CLI는 검증된 시간과 이동을 같은 공개 관찰로 반환한다', () => {
    const output = execFileSync(process.execPath, [
      '--import', 'tsx', 'tools/virtual-clock.ts',
      '--seed', 'v2-clock-cli', '--move', 'e', '--advance', '1200',
    ], { encoding: 'utf8' });
    const result = z.object({
      timeMs: z.number(),
      observation: z.object({ seed: z.string(), turn: z.number(), player: z.object({ pos: z.object({ x: z.number(), y: z.number() }) }) }),
    }).parse(JSON.parse(output));
    expect(result.timeMs).toBe(1200);
    expect(result.observation.seed).toBe('v2-clock-cli');
    expect(result.observation.turn).toBe(1);
    expect(result.observation.player.pos).toEqual({ x: 21, y: 14 });
    const invalid = spawnSync(process.execPath, [
      '--import', 'tsx', 'tools/virtual-clock.ts', '--advance', '1.5',
    ], { encoding: 'utf8' });
    expect(invalid.status).not.toBe(0);
  });

  it('입력이 없어도 준비 후 적이 공격하고 분할 진행은 같은 결과를 만든다', () => {
    const initial = createExperimentalClock(arena());
    const beforeImpact = advance(initial, 799);
    expect(beforeImpact.game.player.hp).toBe(100);
    const impact = advance(beforeImpact, 800);
    expect(impact.game.player.hp).toBeLessThan(100);
    expect(impact.game.eventLog.some((event) => event.type === 'attacked' && event.attackerId === 'a')).toBe(true);
    const whole = advance(initial, 2400);
    for (const frameMs of [7, 16, 33]) {
      let split = initial;
      for (let time = frameMs; time < 2400; time += frameMs) split = advance(split, time);
      split = advance(split, 2400);
      expect(split).toEqual(whole);
    }
  });

  it('이동은 100ms에 확정되고 거부·정지는 시간과 RNG를 소비하지 않는다', () => {
    const initial = createExperimentalClock(arena());
    const original = structuredClone(initial);
    const move = submitExperimentalMove(initial, 'e', content);
    expect(move.ok).toBe(true);
    if (!move.ok) return;
    expect(initial).toEqual(original);
    expect(submitExperimentalMove(move.state, 'e', content)).toEqual({ ok: false, reason: 'busy' });
    expect(advance(move.state, 99).game.player.pos).toEqual({ x: 5, y: 5 });
    const moved = advance(move.state, 100);
    expect(moved.game.player.pos).toEqual({ x: 6, y: 5 });
    expect(moved.game.rng).toEqual(initial.game.rng);
    const paused = setExperimentalPaused(moved, true);
    expect(advance(paused, 1000)).toEqual(paused);
    expect(submitExperimentalMove(paused, 'e', content)).toEqual({ ok: false, reason: 'unavailable' });
    expect(advanceExperimentalClock(moved, 99, content)).toEqual({ ok: false, reason: 'invalid_time' });
  });

  it('이동한 함정에서 사망하면 가상 시간이 그 시점에 멈춘다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const tiles = floor.map.tiles.map((row, y) =>
      row.map((tile, x) => x === 6 && y === 5 ? 'spike_trap' : tile),
    );
    const initial = createExperimentalClock({
      ...base,
      player: { ...base.player, hp: 1 },
      floors: [{ ...floor, map: { ...floor.map, tiles }, enemies: [] }],
    });
    const move = submitExperimentalMove(initial, 'e', content);
    expect(move.ok).toBe(true);
    if (!move.ok) return;
    const result = advance(move.state, 1000);
    expect(result.timeMs).toBe(100);
    expect(result.game.status).toBe('defeat');
    expect(result.game.deathCause?.kind).toBe('terrain');
    expect(result.game.eventLog.slice(-2).map((event) => event.type)).toEqual(['actor_died', 'defeat_slain']);
  });

  it('효과 전 적이 목적지를 점유하면 예약 이동을 취소한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const tiles = floor.map.tiles.map((row, y) =>
      row.map((tile, x) => x === 6 && (y === 4 || y === 6) ? 'wall' : tile),
    );
    const initial = createExperimentalClock({
      ...base,
      floors: [{ ...floor, map: { ...floor.map, tiles }, enemies: [{ ...enemy, pos: { x: 7, y: 5 }, rangedRange: 0 }] }],
    });
    const scheduled = { ...initial, enemies: [{ id: enemy.id, phase: 'impact' as const, at: 50 }] };
    const move = submitExperimentalMove(scheduled, 'e', content);
    expect(move.ok).toBe(true);
    if (!move.ok) return;
    const result = advance(move.state, 100);
    expect(result.game.player.pos).toEqual({ x: 5, y: 5 });
    expect(getCurrentFloorState(result.game).enemies[0]?.pos).toEqual({ x: 6, y: 5 });
    expect(result.pendingMove).toBeUndefined();
  });

  it('동시 적 효과는 ID 순이며 사망하면 뒤 효과와 대기 중 이동을 취소한다', () => {
    const base = arena();
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const game = {
      ...base,
      player: { ...base.player, hp: 1 },
      floors: [{ ...floor, enemies: [
        { ...enemy, id: 'z', pos: { x: 4, y: 5 }, attack: 100 },
        { ...enemy, id: 'a', pos: { x: 5, y: 6 }, attack: 100 },
      ] }],
    };
    const ready = advance(createExperimentalClock(game), 750);
    const move = submitExperimentalMove(ready, 'e', content);
    expect(move.ok).toBe(true);
    if (!move.ok) return;
    const result = advance(move.state, 1000);
    expect(result.timeMs).toBe(800);
    expect(result.game.status).toBe('defeat');
    expect(result.pendingMove).toBeUndefined();
    expect(result.game.eventLog.filter((event) => event.type === 'attacked').map((event) => event.attackerId)).toEqual(['a']);
  });

  it('시야 밖 적의 일정과 위치는 공개 관찰에 노출하지 않는다', () => {
    const game = arena();
    const floor = getCurrentFloorState(game);
    const enemy = floor.enemies[0];
    if (!enemy) throw new Error('조우에 적이 필요합니다');
    const hidden = game.visible.map((row) => row.map(() => false));
    const first = createExperimentalClock({ ...game, visible: hidden, floors: [{ ...floor, enemies: [{ ...enemy, id: 'hidden-a', pos: { x: 3, y: 3 } }] }] });
    const second = createExperimentalClock({ ...game, visible: hidden, floors: [{ ...floor, enemies: [{ ...enemy, id: 'hidden-b', pos: { x: 7, y: 7 } }] }] });
    expect(observeExperimentalClock(first, content)).toEqual(observeExperimentalClock(second, content));
  });
});
