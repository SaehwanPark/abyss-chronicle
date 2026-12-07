import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createNewRun,
  deserializeSave,
  directionBetween,
  effectiveAttack,
  effectiveDefense,
  findPath,
  getCurrentFloorState,
  sameCoord,
  stepGame,
  type Coord,
  type GameState,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

function pathTo(state: GameState, goal: Coord): Coord[] {
  const floor = getCurrentFloorState(state);
  const p = findPath(
    state.player.pos,
    goal,
    floor.map.width,
    floor.map.height,
    (c) => {
      const t = floor.map.tiles[c.y]?.[c.x];
      return Boolean(t && t !== 'wall');
    },
  );
  if (!p) throw new Error('Path must exist');
  return p;
}

describe('Phase 1 던전 루프 계약', () => {
  it('3층 던전에서 계단을 통해 1층->2층->3층 이동 및 유물 회수 후 탈출이 가능하다', () => {
    const session = new GameSession('multifloor-seed', content, 3);
    expect(session.observe().currentFloor).toBe(1);
    expect(session.observe().totalFloors).toBe(3);

    for (let floorIdx = 1; floorIdx <= 3; floorIdx += 1) {
      const st = session.exportState();
      const floor = getCurrentFloorState(st);

      // 3층이면 유물을 먼저 회수한 뒤 탈출 계단으로 이동
      const targets: Coord[] =
        floorIdx === 3 && floor.relicPos
          ? [floor.relicPos, floor.map.exitPos!]
          : [floorIdx < 3 ? floor.map.stairsDownPos! : floor.map.exitPos!];

      for (const goal of targets) {
        let guard = 0;
        while (
          !sameCoord(session.observe().player.pos, goal) &&
          session.observe().status === 'playing' &&
          guard < 250
        ) {
          guard += 1;
          const cur = session.exportState();
          const nextStep = pathTo(cur, goal)[0]!;
          const dir = directionBetween(cur.player.pos, nextStep)!;
          session.act({ type: 'move', dir });
          if (session.observe().player.hp <= 12) {
            const potion = session
              .observe()
              .player.inventory.find((i) => i.kind === 'consumable');
            if (potion) {
              session.act({ type: 'use_item', itemId: potion.id });
            }
          }
        }
        if (
          floorIdx === 3 &&
          floor.relicPos &&
          sameCoord(goal, floor.relicPos) &&
          session.observe().status === 'playing'
        ) {
          session.act({ type: 'pickup' });
        }
      }

      if (session.observe().status !== 'playing') break;

      const res = session.act({ type: 'descend' });
      expect(res.ok).toBe(true);
      if (floorIdx < 3) {
        expect(res.observation.currentFloor).toBe(floorIdx + 1);
        expect(res.observation.onStairs).toBe('up');
      } else {
        expect(res.observation.status).toBe('victory');
      }
    }
  });

  it('아이템 줍기, 장착, 사용, 버리기 및 스탯 반영이 정상 동작한다', () => {
    const base = createNewRun('item-test', content, 1);
    const floor = getCurrentFloorState(base);
    const groundItem = floor.groundItems[0]!;
    // 플레이어를 아이템 위치로 이동한 픽스처
    const stateAtItem: GameState = {
      ...base,
      player: {
        ...base.player,
        pos: groundItem.pos,
        hp: 15,
      },
    };

    const picked = stepGame(stateAtItem, { type: 'pickup' }, content);
    expect(picked.ok).toBe(true);
    if (!picked.ok) return;

    expect(
      picked.state.player.inventory.some((i) => i.id === groundItem.item.id),
    ).toBe(true);

    // 기본 지급 치유 물약 사용
    const used = stepGame(
      picked.state,
      {
        type: 'use_item',
        itemId: 'starter-potion',
      },
      content,
    );
    expect(used.ok).toBe(true);
    if (!used.ok) return;
    expect(used.state.player.hp).toBeGreaterThan(15);

    // 무기/방어구 장착 테스트
    const swordState: GameState = {
      ...used.state,
      player: {
        ...used.state.player,
        inventory: [
          ...used.state.player.inventory,
          {
            id: 'test-sword',
            defId: 'iron_sword',
            name: '강철 검',
            kind: 'weapon',
            attackBonus: 4,
            description: '+4 ATK',
          },
          {
            id: 'test-armor',
            defId: 'chain_mail',
            name: '사슬 갑옷',
            kind: 'armor',
            defenseBonus: 3,
            description: '+3 DEF',
          },
        ],
      },
    };
    const eqW = stepGame(
      swordState,
      {
        type: 'equip_item',
        itemId: 'test-sword',
      },
      content,
    );
    expect(eqW.ok).toBe(true);
    if (!eqW.ok) return;
    expect(effectiveAttack(eqW.state.player)).toBe(
      eqW.state.player.attack + 4,
    );

    const eqA = stepGame(
      eqW.state,
      {
        type: 'equip_item',
        itemId: 'test-armor',
      },
      content,
    );
    expect(eqA.ok).toBe(true);
    if (!eqA.ok) return;
    expect(effectiveDefense(eqA.state.player, content)).toBe(
      eqA.state.player.defense + 3,
    );
  });

  it('적 처치 시 경험치를 획득하고 기준치 도달 시 레벨업한다', () => {
    const base = createNewRun('xp-test', content, 1);
    const floor = getCurrentFloorState(base);
    const enemy = floor.enemies[0]!;
    const readyToKill: GameState = {
      ...base,
      player: {
        ...base.player,
        pos: { x: enemy.pos.x - 1, y: enemy.pos.y },
        xp: 25,
        nextLevelXp: 30,
      },
      floors: base.floors.map((f, idx) =>
        idx === 0
          ? {
              ...f,
              enemies: [{ ...enemy, hp: 1 }],
            }
          : f,
      ),
    };

    const res = stepGame(readyToKill, { type: 'move', dir: 'e' }, content);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.player.level).toBe(2);
    expect(res.state.player.maxHp).toBe(base.player.maxHp + 5);
    expect(res.events.some((e) => e.type === 'leveled_up')).toBe(true);
  });

  it('안전 자동 탐색은 위협 발견 시 중단하고, 안전 휴식은 회복 완료 시 중단한다', () => {
    const session = new GameSession('auto-explore-seed', content, 2);
    const exploreRes = session.autoExplore(80);
    expect(exploreRes.stepsTaken).toBeGreaterThanOrEqual(0);
    expect([
      'new_threat_spotted',
      'item_spotted',
      'fully_explored',
      'took_damage',
    ]).toContain(exploreRes.stoppedReason);

    // 위협이 없는 상태에서 휴식 테스트
    const safeSession = new GameSession('rest-seed', content, 1);
    const st = safeSession.exportState();
    const injuredNoEnemies: GameState = {
      ...st,
      player: { ...st.player, hp: 20, maxHp: 28 },
      floors: st.floors.map((f, i) => (i === 0 ? { ...f, enemies: [] } : f)),
    };
    const restSession = new GameSession('rest-seed', content, 1);
    restSession.loadSave(JSON.stringify(injuredNoEnemies));
    const restRes = restSession.rest(20);
    expect(restRes.stoppedReason).toBe('healed_full');
    expect(restRes.observation.player.hp).toBe(28);
  });

  it('저장 및 복원 라운드트립 후 동일한 액션 실행 시 결정적 결과가 일치한다', () => {
    const s1 = new GameSession('save-roundtrip', content, 3);
    s1.act({ type: 'wait' });
    s1.act({ type: 'move', dir: 'e' });

    const saved = s1.exportSave();
    const s2 = new GameSession('other-seed', content, 3);
    const loaded = s2.loadSave(saved);
    expect(loaded.ok).toBe(true);

    const r1 = s1.act({ type: 'wait' });
    const r2 = s2.act({ type: 'wait' });
    expect(r1).toEqual(r2);
    expect(s1.exportState()).toEqual(s2.exportState());

    // 호환되지 않는 스키마 버전 거부
    const parsed = JSON.parse(saved) as Record<string, unknown>;
    parsed['schemaVersion'] = 999;
    const badLoad = deserializeSave(JSON.stringify(parsed));
    expect(badLoad.ok).toBe(false);
  });
});
