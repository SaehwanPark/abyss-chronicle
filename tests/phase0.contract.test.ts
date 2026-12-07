import { describe, expect, it } from 'vitest';
import { GameSession, projectObservation } from '../src/application/session.ts';
import {
  createNewRun,
  directionBetween,
  DIRECTIONS,
  findPath,
  offsetCoord,
  sameCoord,
  stepGame,
  type Coord,
  type GameState,
} from '../src/engine/index.ts';

function findWalkablePathOnMap(state: GameState, goal: Coord): Coord[] | null {
  return findPath(
    state.player.pos,
    goal,
    state.map.width,
    state.map.height,
    (c) => {
      const tile = state.map.tiles[c.y]?.[c.x];
      return Boolean(tile && tile !== 'wall');
    },
  );
}

describe('Phase 0 엔진 및 세션 계약', () => {
  it('동일 시드와 동일 액션 시퀀스는 완전히 동일한 상태와 이벤트를 생성한다', () => {
    const s1 = new GameSession('det-seed-42');
    const s2 = new GameSession('det-seed-42');

    const actions = [
      { type: 'wait' as const },
      { type: 'move' as const, dir: 'e' as const },
      { type: 'move' as const, dir: 's' as const },
      { type: 'wait' as const },
    ];

    for (const action of actions) {
      const r1 = s1.act(action);
      const r2 = s2.act(action);
      expect(r1.ok).toBe(r2.ok);
      expect(r1.observation).toEqual(r2.observation);
    }
    expect(s1.exportState()).toEqual(s2.exportState());
  });

  it('거부된 명령은 턴, RNG, 이후 유효한 전이 결과를 변경하지 않는다', () => {
    const clean = new GameSession('reject-seed');
    const withReject = new GameSession('reject-seed');

    // 계단이 아닌 곳에서 탈출 시도 -> 거부
    const badExit = withReject.act({ type: 'use_exit' });
    expect(badExit.ok).toBe(false);
    if (!badExit.ok) {
      expect(badExit.reason).toBe('not_on_exit');
    }
    expect(withReject.observe().turn).toBe(0);
    expect(withReject.exportState().rng).toEqual(clean.exportState().rng);

    // 잘못된 스키마 입력 -> 거부
    const badSchema = withReject.act({ type: 'fly_away' });
    expect(badSchema.ok).toBe(false);
    if (!badSchema.ok) {
      expect(badSchema.reason).toBe('invalid_command');
    }

    // 벽 방향 찾아 이동 시도 -> 거부
    const obs = withReject.observe();
    const wallDir = DIRECTIONS.find((dir) => {
      const c = offsetCoord(obs.player.pos, dir);
      return obs.tiles[c.y]?.[c.x] === 'wall';
    });
    if (wallDir) {
      const badWall = withReject.act({ type: 'move', dir: wallDir });
      expect(badWall.ok).toBe(false);
    }

    // 이후 동일한 유효 명령 실행 시 결과가 완전히 일치해야 함
    const rClean = clean.act({ type: 'wait' });
    const rReject = withReject.act({ type: 'wait' });
    expect(rReject).toEqual(rClean);
  });

  it.each(['seed-a', 'seed-b', 'seed-c', 'abyss-0', 'abyss-99'])(
    '생성된 던전(%s)은 시작 위치에서 탈출 계단까지 항상 도달 가능하다',
    (seed) => {
      const state = createNewRun(seed);
      const path = findWalkablePathOnMap(state, state.map.exitPos);
      expect(path).not.toBeNull();
      expect(path!.length).toBeGreaterThan(0);
    },
  );

  it('PlayerObservation은 미탐색 타일과 시야 밖 적 정보를 누출하지 않는다', () => {
    const state = createNewRun('fog-check');
    const obs = projectObservation(state);

    let hasUnknown = false;
    for (let y = 0; y < obs.mapHeight; y += 1) {
      for (let x = 0; x < obs.mapWidth; x += 1) {
        if (!state.explored[y]?.[x]) {
          expect(obs.tiles[y]?.[x]).toBe('unknown');
          hasUnknown = true;
        }
      }
    }
    expect(hasUnknown).toBe(true);

    // 시야 밖 적은 visibleEnemies에 포함되지 않아야 함
    for (const enemy of obs.visibleEnemies) {
      expect(obs.visible[enemy.pos.y]?.[enemy.pos.x]).toBe(true);
    }
  });

  it('탈출 계단까지 이동하여 승리할 수 있고, 종료 후 명령은 거부된다', () => {
    const session = new GameSession('victory-run');
    const initialState = session.exportState();
    const path = findWalkablePathOnMap(initialState, initialState.map.exitPos);
    expect(path).not.toBeNull();

    // 계단까지 경로를 따라 이동 (도중 적이 막으면 공격으로 처치)
    let safety = 0;
    while (
      !sameCoord(session.observe().player.pos, initialState.map.exitPos) &&
      session.observe().status === 'playing' &&
      safety < 200
    ) {
      safety += 1;
      const curState = session.exportState();
      const curPath = findWalkablePathOnMap(curState, curState.map.exitPos);
      expect(curPath).not.toBeNull();
      const nextStep = curPath![0]!;
      const dir = directionBetween(curState.player.pos, nextStep)!;
      const res = session.act({ type: 'move', dir });
      expect(res.ok).toBe(true);
    }

    if (session.observe().status === 'playing') {
      const exitRes = session.act({ type: 'use_exit' });
      expect(exitRes.ok).toBe(true);
      expect(exitRes.observation.status).toBe('victory');

      const afterEnd = session.act({ type: 'wait' });
      expect(afterEnd.ok).toBe(false);
      if (!afterEnd.ok) {
        expect(afterEnd.reason).toBe('game_over');
      }
    }
  });

  it('플레이어가 적에게 패배하면 defeat 상태가 된다', () => {
    const base = createNewRun('defeat-test');
    const enemy = base.enemies[0]!;
    // 플레이어를 적 바로 옆에 HP 1 상태로 배치한 결정적 픽스처
    const nearDeath: GameState = {
      ...base,
      player: {
        ...base.player,
        pos: { x: enemy.pos.x - 1, y: enemy.pos.y },
        hp: 1,
      },
    };
    const res = stepGame(nearDeath, { type: 'wait' });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.state.status).toBe('defeat');
      expect(res.state.player.hp).toBe(0);
      expect(res.events.some((e) => e.type === 'defeat_slain')).toBe(true);
    }
  });
});
