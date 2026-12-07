import { computeFov, hasLineOfSight, mergeExplored } from './fov.ts';
import { generateFloor } from './mapgen.ts';
import { findPath } from './pathfinding.ts';
import { createRng } from './rng.ts';
import type {
  Actor,
  Coord,
  GameAction,
  GameEvent,
  GameRejection,
  GameState,
  GameStepResult,
} from './types.ts';
import {
  chebyshevDistance,
  inBounds,
  offsetCoord,
  sameCoord,
} from './types.ts';

export const ENGINE_VERSION = '0.1.0';

function reject(
  reason: GameRejection['reason'],
  message: string,
): GameRejection {
  return { ok: false, reason, message };
}

function computeDamage(attacker: Actor, defender: Actor): number {
  return Math.max(1, attacker.attack - defender.defense);
}

function createEmptyExplored(width: number, height: number): boolean[][] {
  return Array.from({ length: height }, () =>
    Array.from({ length: width }, () => false),
  );
}

/** 주어진 시드로 새로운 Phase 0 던전 런 상태를 생성합니다. */
export function createNewRun(seed: string): GameState {
  const initialRng = createRng(seed);
  const { map, enemySpawns, nextRng } = generateFloor(initialRng);

  const player: Actor = {
    id: 'player',
    kind: 'player',
    name: '모험가',
    pos: map.startPos,
    hp: 24,
    maxHp: 24,
    attack: 5,
    defense: 1,
    fovRadius: 7,
  };

  const enemies: Actor[] = enemySpawns.map((pos, index) => ({
    id: `goblin-${index + 1}`,
    kind: 'goblin',
    name: `고블린 #${index + 1}`,
    pos,
    hp: 10,
    maxHp: 10,
    attack: 3,
    defense: 0,
    fovRadius: 6,
  }));

  const visible = computeFov(map, player.pos, player.fovRadius);
  const explored = mergeExplored(
    createEmptyExplored(map.width, map.height),
    visible,
  );

  return {
    version: ENGINE_VERSION,
    seed,
    rng: nextRng,
    turn: 0,
    status: 'playing',
    map,
    player,
    enemies,
    explored,
    visible,
    eventLog: [{ type: 'run_started', seed }],
  };
}

/** 적들의 턴을 ID 순으로 결정적 실행합니다. */
function runEnemyTurns(
  state: GameState,
  turnEvents: GameEvent[],
): { player: Actor; enemies: Actor[]; status: GameState['status'] } {
  let player = state.player;
  const enemies = [...state.enemies].sort((a, b) => a.id.localeCompare(b.id));
  let status: GameState['status'] = state.status;

  for (let i = 0; i < enemies.length; i += 1) {
    const enemy = enemies[i];
    if (!enemy || enemy.hp <= 0 || status !== 'playing') continue;

    const dist = chebyshevDistance(enemy.pos, player.pos);
    const seesPlayer =
      dist <= enemy.fovRadius &&
      hasLineOfSight(state.map, enemy.pos, player.pos);

    if (!seesPlayer) {
      continue;
    }

    if (dist === 1) {
      const damage = computeDamage(enemy, player);
      const nextHp = Math.max(0, player.hp - damage);
      player = { ...player, hp: nextHp };
      turnEvents.push({
        type: 'attacked',
        attackerId: enemy.id,
        attackerName: enemy.name,
        targetId: player.id,
        targetName: player.name,
        damage,
        targetHpAfter: nextHp,
      });

      if (nextHp <= 0) {
        turnEvents.push({
          type: 'actor_died',
          actorId: player.id,
          actorName: player.name,
          byActorId: enemy.id,
        });
        turnEvents.push({
          type: 'defeat_slain',
          turn: state.turn,
        });
        status = 'defeat';
      }
      continue;
    }

    const occupiedKeys = new Set<string>([`${player.pos.x},${player.pos.y}`]);
    for (const other of enemies) {
      if (other.id !== enemy.id && other.hp > 0) {
        occupiedKeys.add(`${other.pos.x},${other.pos.y}`);
      }
    }

    const path = findPath(
      enemy.pos,
      player.pos,
      state.map.width,
      state.map.height,
      (c: Coord) => {
        const tile = state.map.tiles[c.y]?.[c.x];
        if (!tile || tile === 'wall') return false;
        if (sameCoord(c, player.pos)) return true;
        return !occupiedKeys.has(`${c.x},${c.y}`);
      },
    );

    const nextStep = path?.[0];
    if (nextStep && !sameCoord(nextStep, player.pos)) {
      const from = enemy.pos;
      enemies[i] = { ...enemy, pos: nextStep };
      turnEvents.push({
        type: 'moved',
        actorId: enemy.id,
        from,
        to: nextStep,
      });
    }
  }

  return { player, enemies, status };
}

/**
 * 순수 상태 전이 함수: stepGame(state, action) -> { ok: true, state, events } | GameRejection
 * 잘못된 입력(거부)은 턴이나 RNG 상태를 절대 변경하지 않습니다.
 */
export function stepGame(
  state: GameState,
  action: GameAction,
): GameStepResult {
  if (state.status !== 'playing') {
    return reject('game_over', '게임이 이미 종료되었습니다.');
  }

  const turnEvents: GameEvent[] = [];
  let player = state.player;
  let enemies = [...state.enemies];
  let status: GameState['status'] = state.status;

  if (action.type === 'wait') {
    turnEvents.push({ type: 'waited', actorId: player.id });
  } else if (action.type === 'use_exit') {
    if (!sameCoord(player.pos, state.map.exitPos)) {
      return reject('not_on_exit', '탈출 계단 위에 있지 않습니다.');
    }
    const nextTurn = state.turn + 1;
    turnEvents.push({ type: 'victory_escaped', turn: nextTurn });
    const nextState: GameState = {
      ...state,
      turn: nextTurn,
      status: 'victory',
      eventLog: [...state.eventLog, ...turnEvents],
    };
    return { ok: true, state: nextState, events: turnEvents };
  } else if (action.type === 'move') {
    const dest = offsetCoord(player.pos, action.dir);
    if (!inBounds(state.map, dest)) {
      return reject('out_of_bounds', '던전 경계 밖으로 이동할 수 없습니다.');
    }
    const destTile = state.map.tiles[dest.y]?.[dest.x];
    if (!destTile || destTile === 'wall') {
      return reject('blocked_by_wall', '벽으로 가로막혀 있습니다.');
    }

    const targetIndex = enemies.findIndex(
      (e) => e.hp > 0 && sameCoord(e.pos, dest),
    );
    if (targetIndex !== -1) {
      const target = enemies[targetIndex]!;
      const damage = computeDamage(player, target);
      const nextHp = Math.max(0, target.hp - damage);
      enemies[targetIndex] = { ...target, hp: nextHp };
      turnEvents.push({
        type: 'attacked',
        attackerId: player.id,
        attackerName: player.name,
        targetId: target.id,
        targetName: target.name,
        damage,
        targetHpAfter: nextHp,
      });

      if (nextHp <= 0) {
        turnEvents.push({
          type: 'actor_died',
          actorId: target.id,
          actorName: target.name,
          byActorId: player.id,
        });
        enemies = enemies.filter((e) => e.hp > 0);
      }
    } else {
      const from = player.pos;
      player = { ...player, pos: dest };
      turnEvents.push({
        type: 'moved',
        actorId: player.id,
        from,
        to: dest,
      });
    }
  } else {
    return reject('invalid_command', '알 수 없는 명령입니다.');
  }

  const nextTurn = state.turn + 1;
  const visible = computeFov(state.map, player.pos, player.fovRadius);
  const explored = mergeExplored(state.explored, visible);

  const intermediateState: GameState = {
    ...state,
    turn: nextTurn,
    status,
    player,
    enemies,
    visible,
    explored,
  };

  const enemyOutcome = runEnemyTurns(intermediateState, turnEvents);

  const finalState: GameState = {
    ...intermediateState,
    player: enemyOutcome.player,
    enemies: enemyOutcome.enemies,
    status: enemyOutcome.status,
    eventLog: [...state.eventLog, ...turnEvents],
  };

  return {
    ok: true,
    state: finalState,
    events: turnEvents,
  };
}
