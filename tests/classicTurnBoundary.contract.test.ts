import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState, stepGame } from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('클래식 플레이어 턴 경계', () => {
  it('대기 뒤 상태 피해와 만료를 처리하고 자원과 쿨다운을 갱신한다', () => {
    const initial = createNewRun('v2-classic-tick', content, 1);
    const floor = getCurrentFloorState(initial);
    const state = {
      ...initial,
      player: {
        ...initial.player,
        stamina: 0,
        mana: 0,
        cooldowns: { skill: 2 },
        statuses: [{ statusId: 'burning', remainingTurns: 1 }],
      },
      floors: [{ ...floor, enemies: [] }],
    };
    const result = stepGame(state, { type: 'wait' }, content);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.turn).toBe(1);
    expect(result.state.player.hp).toBe(state.player.hp - 3);
    expect(result.state.player.stamina).toBe(1);
    expect(result.state.player.mana).toBe(1);
    expect(result.state.player.cooldowns).toEqual({ skill: 1 });
    expect(result.state.player.statuses).toEqual([]);
    expect(result.events.map((event) => event.type)).toEqual([
      'waited', 'status_ticked', 'status_expired',
    ]);
  });
});
