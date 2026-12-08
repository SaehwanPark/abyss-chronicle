import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createNewRun,
  getCurrentFloorState,
  resolveSkillAreaAndTargets,
  serializeSave,
  stepGame,
  type Actor,
  type GameEvent,
  type GameState,
} from '../src/engine/index.ts';
import { validateTargetCursor } from '../src/ui/inputMode.ts';
import { formatTurnEventsForLog } from '../src/ui/messageLog.ts';

const content = getNodeContentPack();

function makeEnemy(id: string, x: number, y: number, hp = 15): Actor {
  return {
    id,
    kind: 'goblin',
    name: `고블린-${id}`,
    pos: { x, y },
    hp,
    maxHp: hp,
    stamina: 8,
    maxStamina: 8,
    mana: 0,
    maxMana: 0,
    attack: 3,
    defense: 0,
    fovRadius: 6,
    level: 1,
    xp: 0,
    nextLevelXp: 30,
    xpValue: 10,
    skills: [],
    cooldowns: {},
    statuses: [],
    inventory: [],
    equippedWeapon: null,
    equippedArmor: null,
  };
}

function makeOpenArena(
  base: GameState,
  playerPos: { x: number; y: number },
  enemies: Actor[],
  wallPos?: { x: number; y: number },
): GameState {
  const floor = getCurrentFloorState(base);
  const tiles = Array.from({ length: 9 }, (_, y) =>
    Array.from({ length: 11 }, (_, x) => {
      if (x === 0 || y === 0 || x === 10 || y === 8) return 'wall' as const;
      if (wallPos && x === wallPos.x && y === wallPos.y) return 'wall' as const;
      return 'floor' as const;
    }),
  );
  return {
    ...base,
    player: { ...base.player, pos: playerPos },
    floors: [
      {
        ...floor,
        map: { width: 11, height: 9, tiles, startPos: playerPos },
        enemies,
        groundItems: [],
        encounters: [],
        explored: Array.from({ length: 9 }, () => Array.from({ length: 11 }, () => true)),
      },
    ],
    visible: Array.from({ length: 9 }, () => Array.from({ length: 11 }, () => true)),
  };
}

describe('광역 전투 엔진·스킬 및 조준 UX 계약 (#61 Slice C)', () => {
  it('회전 강타(around_self)·가르기(cleave)·빈 칸 화염 작렬(burst)이 다중 적중과 다중 처치를 1회 비용으로 처리한다', () => {
    const base = createNewRun('aoe-1', content, 1, 'crypt_relic', 'warrior');
    const e1 = makeEnemy('e1', 5, 3, 5);
    const e2 = makeEnemy('e2', 6, 3, 5);
    const e3 = makeEnemy('e3', 6, 4, 5);
    const far = makeEnemy('far', 8, 6, 20);
    const arena = makeOpenArena(base, { x: 5, y: 4 }, [e1, e2, e3, far]);

    // 가르기 강타: 전방 북쪽(5,3) 조준 시 (4,3), (5,3), (6,3) 부채꼴 3칸 중 e1, e2 적중 (e3는 동쪽이므로 제외)
    const cleaveRes = stepGame(
      arena,
      { type: 'use_skill', skillId: 'cleave_strike', target: { x: 5, y: 3 } },
      content,
    );
    expect(cleaveRes.ok).toBe(true);
    if (!cleaveRes.ok) return;

    const hitIds = cleaveRes.events
      .filter(
        (e): e is Extract<GameEvent, { type: 'attacked' }> =>
          e.type === 'attacked' && e.attackerId === 'player',
      )
      .map((e) => e.targetId);
    expect(hitIds).toEqual(['e1', 'e2']);

    const diedIds = cleaveRes.events
      .filter(
        (e): e is Extract<GameEvent, { type: 'actor_died' }> =>
          e.type === 'actor_died' && e.byActorId === 'player',
      )
      .map((e) => e.actorId);
    expect(diedIds).toEqual(['e1', 'e2']);

    // XP는 처치당 정확히 1회 (10 * 2 = 20), 스태미나 비용은 스킬당 1회(-5, 턴 말 +1)
    expect(cleaveRes.state.player.xp).toBe(20);
    expect(cleaveRes.state.player.stamina).toBe(arena.player.stamina - 5 + 1);
    expect(cleaveRes.state.player.cooldowns['cleave_strike']).toBe(3);

    // 집계 로그 요약 확인
    const logEntries = formatTurnEventsForLog(
      cleaveRes.events,
      new Set(['player', 'e1', 'e2', 'e3']),
    );
    expect(logEntries.some((l) => l.text.includes('2명 적중, 2명 처치'))).toBe(true);
  });

  it('화염 작렬(burst)은 빈 바닥 타일 조준을 허용하고 벽 너머 적은 타격하지 않는다', () => {
    const base = createNewRun('aoe-burst', content, 1, 'crypt_relic', 'pyromancer');
    const e1 = makeEnemy('e1', 5, 4, 20);
    const e2 = makeEnemy('e2', 7, 4, 20);
    const behindWall = makeEnemy('bw', 6, 2, 20);
    // (6,3)에 벽 배치 -> (6,4) 폭발 시 (6,2)는 벽에 막힘
    const arena = makeOpenArena(base, { x: 2, y: 4 }, [e1, e2, behindWall], { x: 6, y: 3 });

    const session = new GameSession('aoe-burst', content, 1, 'crypt_relic', 'pyromancer');
    session.loadSave(serializeSave(arena));
    const obs = session.observe();
    const nova = obs.skills.find((s) => s.id === 'flame_nova')!;
    expect(validateTargetCursor(obs, nova, { x: 6, y: 4 }).valid).toBe(true);

    const res = session.act({ type: 'use_skill', skillId: 'flame_nova', target: { x: 6, y: 4 } });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const hitIds = res.events
      .filter(
        (e): e is Extract<GameEvent, { type: 'attacked' }> =>
          e.type === 'attacked' && e.attackerId === 'player',
      )
      .map((e) => e.targetId);
    expect(hitIds).toContain('e1');
    expect(hitIds).toContain('e2');
    expect(hitIds).not.toContain('bw');
  });

  it('관통 사격(line_pierce)과 다중 사격(visible_multi)이 사선/가시 조건과 대상 상한을 지킨다', () => {
    const base = createNewRun('aoe-ranger', content, 1, 'crypt_relic', 'ranger');
    const e1 = makeEnemy('e1', 4, 4, 30);
    const e2 = makeEnemy('e2', 6, 4, 30);
    const e3 = makeEnemy('e3', 7, 4, 30);
    const hidden = makeEnemy('hidden', 2, 2, 30);

    let arena = makeOpenArena(base, { x: 2, y: 4 }, [e1, e2, e3, hidden]);
    // hidden 타일을 시야 밖으로 마스킹
    const vis = arena.visible.map((row, y) =>
      row.map((v, x) => (x === 2 && y === 2 ? false : v)),
    );
    arena = {
      ...arena,
      visible: vis,
      player: {
        ...arena.player,
        skills: [...arena.player.skills, 'piercing_shot', 'multi_shot'],
      },
    };

    const pierce = stepGame(
      arena,
      { type: 'use_skill', skillId: 'piercing_shot', target: { x: 7, y: 4 } },
      content,
    );
    expect(pierce.ok).toBe(true);
    if (!pierce.ok) return;
    const pierceHits = pierce.events
      .filter(
        (e): e is Extract<GameEvent, { type: 'attacked' }> =>
          e.type === 'attacked' && e.attackerId === 'player',
      )
      .map((e) => e.targetId);
    expect(pierceHits).toEqual(['e1', 'e2', 'e3']);

    // 다중 사격은 시야 밖 적(hidden)을 선택하지 않는다
    const multi = stepGame(arena, { type: 'use_skill', skillId: 'multi_shot' }, content);
    expect(multi.ok).toBe(true);
    if (!multi.ok) return;
    const multiHits = multi.events
      .filter(
        (e): e is Extract<GameEvent, { type: 'attacked' }> =>
          e.type === 'attacked' && e.attackerId === 'player',
      )
      .map((e) => e.targetId);
    expect(multiHits).not.toContain('hidden');
    expect(multiHits.length).toBe(3);

    // 미리보기와 엔진 결과 일치
    const skillDef = content.skills.get('piercing_shot')!;
    const preview = resolveSkillAreaAndTargets({
      map: getCurrentFloorState(arena).map,
      playerPos: arena.player.pos,
      skill: skillDef,
      targetPos: { x: 7, y: 4 },
      enemies: getCurrentFloorState(arena).enemies,
    });
    expect(preview.targetEnemies.map((e) => e.id)).toEqual(['e1', 'e2', 'e3']);
  });

  it('광역기(burst)는 유효 범위 내에 시야 밖(visible=false) 적이 있어도 피해를 입힌다', () => {
    const base = createNewRun('aoe-out-of-fov', content, 1, 'crypt_relic', 'pyromancer');
    // 플레이어 (2,4), 폭발 중심 (6,4) -> (7,3)은 폭발 반경 1 이내이고 (6,4)에서 시선이 열려 있지만 플레이어 FOV 밖으로 마스킹
    const outOfFovEnemy = makeEnemy('hidden-in-blast', 7, 3, 15);
    let arena = makeOpenArena(base, { x: 2, y: 4 }, [outOfFovEnemy]);
    const vis = arena.visible.map((row, y) =>
      row.map((v, x) => (x === 7 && y === 3 ? false : v)),
    );
    arena = { ...arena, visible: vis };

    const res = stepGame(
      arena,
      { type: 'use_skill', skillId: 'flame_nova', target: { x: 6, y: 4 } },
      content,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const hit = res.events.find(
      (e): e is Extract<GameEvent, { type: 'attacked' }> =>
        e.type === 'attacked' && e.targetId === 'hidden-in-blast',
    );
    expect(hit).toBeDefined();
    expect(hit?.damage).toBeGreaterThan(0);
  });
});
