import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { buildRunRecord } from '../src/engine/records.ts';
import { deserializeSave, serializeSave } from '../src/engine/save.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';
import { resolveActorTextureKey, resolveItemTextureKey } from '../src/renderer/visualRegistry.ts';

describe('캠페인 A1: 잊힌 왕국 전체 지역 그래프·특수 사건·왕의 성채 완결 계약 (#81)', () => {
  const pack = getNodeContentPack();

  it('forgotten_kingdom 그래프·적·고유 장비·시각 매핑이 정상 검증된다', () => {
    const scenario = pack.scenarios.get('forgotten_kingdom');
    expect(scenario).toBeDefined();
    expect(scenario?.graph?.nodes).toHaveLength(14);
    expect(scenario?.graph?.edges).toHaveLength(17);

    for (const enemyId of [
      'fk_kings_hound_beast',
      'fk_mine_overseer',
      'fk_tomb_warden',
      'fk_gate_champion',
      'fk_cathedral_archon',
      'fk_garden_warden',
      'fk_fallen_king',
    ]) {
      expect(resolveActorTextureKey(enemyId, 'warrior')).toBeTruthy();
    }
    for (const itemId of [
      'fk_royal_greatsword',
      'fk_silver_longbow',
      'fk_cathedral_scepter',
      'fk_royal_guard_mail',
      'fk_garden_cloak',
      'fk_kings_vestment',
    ]) {
      const def = pack.items.get(itemId)!;
      expect(resolveItemTextureKey(def.id, def.kind)).toBeTruthy();
    }
  });

  it('입구→광산→호수(침수 사원 왕복)→관문→대성당→왕의 성채 경로와 저장/복원이 동작한다', () => {
    let state = createNewRun('fk-a1-route', pack, undefined, 'forgotten_kingdom', 'ranger');
    expect(state.floors[0]!.nodeId).toBe('fk_entrance');

    const travel = (targetNodeId: string) => {
      const curFloor = state.floors[state.currentFloor - 1]!;
      const portal = curFloor.portals!.find((p) => p.targetNodeId === targetNodeId)!;
      const res = stepGame(
        {
          ...state,
          player: { ...state.player, pos: { ...portal.pos } },
          floors: state.floors.map((f, idx) =>
            idx === state.currentFloor - 1 ? { ...f, gateBossId: undefined } : f,
          ),
        },
        {
          type: 'travel_portal',
          portalId: portal.id,
          confirmOneWay: portal.bidirectional ? undefined : true,
        },
        pack,
      );
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error(res.message);
      state = res.state;
    };

    travel('fk_mine_1');
    travel('fk_mine_2');
    travel('fk_lake');
    travel('fk_sunken_temple');
    travel('fk_lake');
    travel('fk_royal_gate');
    travel('fk_crimson_cathedral');
    travel('fk_kings_citadel');

    expect(state.floors[state.currentFloor - 1]!.nodeId).toBe('fk_kings_citadel');
    expect(state.floors[state.currentFloor - 1]!.map.exitPos).toBeDefined();

    // 저장/복원 정합성
    const loaded = deserializeSave(serializeSave(state));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) throw new Error(loaded.message);
    expect(loaded.state.visitedNodeIds).toContain('fk_kings_citadel');

    // 탈출 및 기록
    const exitPos = loaded.state.floors[loaded.state.currentFloor - 1]!.map.exitPos!;
    const escaped = stepGame(
      {
        ...loaded.state,
        player: { ...loaded.state.player, pos: { ...exitPos } },
        floors: loaded.state.floors.map((f, idx) =>
          idx === loaded.state.currentFloor - 1 ? { ...f, gateBossId: undefined } : f,
        ),
      },
      { type: 'use_exit' },
      pack,
    );
    expect(escaped.ok).toBe(true);
    if (!escaped.ok) throw new Error(escaped.message);
    expect(escaped.state.status).toBe('victory');

    const rec = buildRunRecord(escaped.state, pack, '2026-12-09T00:00:00Z');
    expect(rec?.rankingGroup).toBe('forgotten_kingdom:combat-v2:rewards-v2:forge-v1');
  });

  it('5직업 모두 forgotten_kingdom 시작 및 관찰이 정상 동작한다', () => {
    for (const classId of ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin']) {
      const session = new GameSession(`fk-${classId}`, pack, undefined, 'forgotten_kingdom', classId);
      const obs = session.observe();
      expect(obs.status).toBe('playing');
      expect(obs.currentNodeId).toBe('fk_entrance');
    }
  });
});
