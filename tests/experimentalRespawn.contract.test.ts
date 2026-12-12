import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  advanceExperimentalClock, createExperimentalClock, observeExperimentalClock,
  setExperimentalPaused, submitExperimentalMove,
} from '../src/application/experimentalClock.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/index.ts';

const content = getNodeContentPack();

function fixture(counter = 0) {
  const base = createNewRun('respawn-cap', content, undefined, 'deep_campaign', 'warrior');
  const floor = getCurrentFloorState(base);
  const explored = floor.explored.map((row, y) => row.map((value, x) => value || floor.map.tiles[y]?.[x] === 'floor'));
  return { ...base, floors: [{ ...floor, enemies: [], explored, respawnTurnCounter: counter }, ...base.floors.slice(1)] };
}

function advance(state: ReturnType<typeof createExperimentalClock>, time: number) {
  const result = advanceExperimentalClock(state, time, content);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe('실험 시계의 유한 재출현', () => {
  it('36초에 기존 시야·예산 규칙으로 생성하며 새 적은 이후 준비한다', () => {
    const initial = createExperimentalClock(fixture());
    const before = advance(initial, 35999);
    expect(getCurrentFloorState(before.game).respawnTurnCounter).toBe(59);
    expect(getCurrentFloorState(before.game).enemies).toEqual([]);
    const spawned = advance(before, 36000);
    const floor = getCurrentFloorState(spawned.game);
    expect(floor.respawnTurnCounter).toBe(60);
    expect(floor.enemies.length).toBeGreaterThanOrEqual(2);
    expect(floor.enemies.length).toBeLessThanOrEqual(4);
    expect(floor.enemies.every((enemy) => enemy.isRespawned && !spawned.game.visible[enemy.pos.y]?.[enemy.pos.x])).toBe(true);
    expect(spawned.enemies.every((entry) => entry.phase === 'ready' && entry.at === 36600)).toBe(true);
    expect(observeExperimentalClock(spawned, content).observation.visibleEnemies).toEqual([]);
    for (const enemy of floor.enemies) {
      expect(JSON.stringify(observeExperimentalClock(spawned, content))).not.toContain(enemy.id);
    }
    let split = initial;
    for (let time = 997; time < 36000; time += 997) split = advance(split, time);
    expect(advance(split, 36000)).toEqual(spawned);
  });

  it('남은 카운터는 행동 횟수가 아닌 시간으로 진행하고 정지 중 동결된다', () => {
    const initial = createExperimentalClock(fixture(59));
    const paused = setExperimentalPaused(initial, true);
    expect(advance(paused, 600)).toEqual(paused);
    const directions = [['n', 's'], ['e', 'w'], ['s', 'n'], ['w', 'e']] as const;
    const first = directions.map(([forward, back]) => ({ move: submitExperimentalMove(initial, forward, content), back }))
      .find((candidate) => candidate.move.ok);
    if (!first || !first.move.ok) throw new Error('왕복 가능한 시작 위치가 필요합니다');
    const moved = advance(first.move.state, 300);
    const back = submitExperimentalMove(moved, first.back, content);
    if (!back.ok) throw new Error('복귀 이동이 필요합니다');
    const travelled = advance(back.state, 600);
    const idle = advance(initial, 600);
    expect(travelled.game.player.pos).toEqual(initial.game.player.pos);
    expect(getCurrentFloorState(travelled.game).enemies).toEqual(getCurrentFloorState(idle.game).enemies);
    expect(travelled.game.rng).toEqual(idle.game.rng);
    expect(travelled.game.turn).toBe(2);
    expect(idle.game.turn).toBe(0);
  });

  it('시야 밖 재출현은 공개 관찰을 바꾸지 않고 동시 사망은 생성을 취소한다', () => {
    const base = fixture(59);
    const floor = getCurrentFloorState(base);
    const active = createExperimentalClock(base);
    const disabled = createExperimentalClock({ ...base, floors: [{ ...floor, respawnEnabled: false }, ...base.floors.slice(1)] });
    expect(observeExperimentalClock(advance(active, 600), content)).toEqual(observeExperimentalClock(advance(disabled, 600), content));
    const dying = createExperimentalClock({ ...base,
      player: { ...base.player, hp: 1, statuses: [{ statusId: 'burning', remainingTurns: 1 }] },
    });
    const result = advance(dying, 600);
    expect(result.game.status).toBe('defeat');
    expect(getCurrentFloorState(result.game).respawnTurnCounter).toBe(59);
    expect(getCurrentFloorState(result.game).enemies).toEqual([]);
    expect(result.game.rng).toEqual(dying.game.rng);
  });

  it('비활성 층과 소진된 유한 예산은 적이나 RNG를 생성하지 않는다', () => {
    const base = fixture(59);
    const floor = getCurrentFloorState(base);
    const disabled = createExperimentalClock({ ...base, floors: [{ ...floor, respawnEnabled: false }, ...base.floors.slice(1)] });
    expect(disabled.respawnTickAt).toBeUndefined();
    expect(getCurrentFloorState(advance(disabled, 36000).game).respawnTurnCounter).toBe(59);
    const exhausted = createExperimentalClock({ ...base, floors: [{ ...floor, respawnCount: floor.respawnMaxTotal }, ...base.floors.slice(1)] });
    const result = advance(exhausted, 600);
    expect(getCurrentFloorState(result.game).enemies).toEqual([]);
    expect(result.game.rng).toEqual(exhausted.game.rng);
  });
});
