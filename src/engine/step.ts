import { computeFov, hasLineOfSight, mergeExplored } from './fov.ts';
import { generateFloor } from './mapgen.ts';
import { findPath } from './pathfinding.ts';
import { createRng } from './rng.ts';
import type {
  Actor,
  Coord,
  FloorState,
  GameAction,
  GameEvent,
  GameRejection,
  GameState,
  GameStepResult,
  ItemInstance,
} from './types.ts';
import {
  chebyshevDistance,
  inBounds,
  offsetCoord,
  sameCoord,
} from './types.ts';

export const ENGINE_VERSION = '0.2.0';
export const SAVE_SCHEMA_VERSION = 1;
export const MAX_INVENTORY_SIZE = 12;

function reject(
  reason: GameRejection['reason'],
  message: string,
): GameRejection {
  return { ok: false, reason, message };
}

export function effectiveAttack(actor: Actor): number {
  return actor.attack + (actor.equippedWeapon?.attackBonus ?? 0);
}

export function effectiveDefense(actor: Actor): number {
  return actor.defense + (actor.equippedArmor?.defenseBonus ?? 0);
}

function computeDamage(attacker: Actor, defender: Actor): number {
  return Math.max(1, effectiveAttack(attacker) - effectiveDefense(defender));
}

function createEmptyExplored(width: number, height: number): boolean[][] {
  return Array.from({ length: height }, () =>
    Array.from({ length: width }, () => false),
  );
}

export function getCurrentFloorState(state: GameState): FloorState {
  const floor = state.floors[state.currentFloor - 1];
  if (!floor) {
    throw new Error(`Invalid floor index: ${state.currentFloor}`);
  }
  return floor;
}

function replaceCurrentFloor(
  state: GameState,
  updatedFloor: FloorState,
): readonly FloorState[] {
  return state.floors.map((f, idx) =>
    idx === state.currentFloor - 1 ? updatedFloor : f,
  );
}

function awardXp(
  player: Actor,
  amount: number,
  events: GameEvent[],
): Actor {
  if (amount <= 0) return player;
  let updated: Actor = { ...player, xp: player.xp + amount };
  events.push({ type: 'xp_gained', amount, totalXp: updated.xp });

  while (updated.xp >= updated.nextLevelXp) {
    const newLevel = updated.level + 1;
    const maxHpBonus = 5;
    const attackBonus = 1;
    updated = {
      ...updated,
      level: newLevel,
      maxHp: updated.maxHp + maxHpBonus,
      hp: Math.min(updated.maxHp + maxHpBonus, updated.hp + maxHpBonus),
      attack: updated.attack + attackBonus,
      nextLevelXp: newLevel * 30,
    };
    events.push({
      type: 'leveled_up',
      newLevel,
      maxHpBonus,
      attackBonus,
    });
  }

  return updated;
}

/** 주어진 시드로 다층(기본 3층) 던전 런 상태를 생성합니다. */
export function createNewRun(seed: string, totalFloors = 3): GameState {
  let rng = createRng(seed);
  const floors: FloorState[] = [];

  for (let depth = 1; depth <= totalFloors; depth += 1) {
    const generated = generateFloor(rng, depth, totalFloors);
    rng = generated.nextRng;
    floors.push({
      depth,
      map: generated.map,
      enemies: generated.enemies,
      groundItems: generated.groundItems,
      explored: createEmptyExplored(
        generated.map.width,
        generated.map.height,
      ),
    });
  }

  const firstFloor = floors[0]!;
  const player: Actor = {
    id: 'player',
    kind: 'player',
    name: '모험가',
    pos: firstFloor.map.startPos,
    hp: 26,
    maxHp: 26,
    attack: 5,
    defense: 1,
    fovRadius: 7,
    level: 1,
    xp: 0,
    nextLevelXp: 30,
    inventory: [
      {
        id: 'starter-potion',
        defId: 'healing_potion',
        name: '치유 물약',
        kind: 'consumable',
        healAmount: 10,
        description: 'HP를 10 회복합니다.',
      },
    ],
    equippedWeapon: null,
    equippedArmor: null,
  };

  const visible = computeFov(firstFloor.map, player.pos, player.fovRadius);
  floors[0] = {
    ...firstFloor,
    explored: mergeExplored(firstFloor.explored, visible),
  };

  return {
    version: ENGINE_VERSION,
    schemaVersion: SAVE_SCHEMA_VERSION,
    seed,
    rng,
    turn: 0,
    status: 'playing',
    totalFloors,
    currentFloor: 1,
    floors,
    player,
    visible,
    eventLog: [{ type: 'run_started', seed }],
  };
}

/** 현재 층의 적 턴을 ID 순으로 결정적 실행합니다. */
function runEnemyTurns(
  state: GameState,
  turnEvents: GameEvent[],
): { player: Actor; enemies: Actor[]; status: GameState['status'] } {
  const floor = getCurrentFloorState(state);
  let player = state.player;
  const enemies = [...floor.enemies].sort((a, b) => a.id.localeCompare(b.id));
  let status: GameState['status'] = state.status;

  for (let i = 0; i < enemies.length; i += 1) {
    const enemy = enemies[i];
    if (!enemy || enemy.hp <= 0 || status !== 'playing') continue;

    const dist = chebyshevDistance(enemy.pos, player.pos);
    const seesPlayer =
      dist <= enemy.fovRadius &&
      hasLineOfSight(floor.map, enemy.pos, player.pos);

    let targetPos: Coord | undefined = enemy.lastSeenPlayerPos;
    if (seesPlayer) {
      targetPos = player.pos;
      enemies[i] = { ...enemy, lastSeenPlayerPos: player.pos };
    } else if (!targetPos) {
      continue;
    }

    if (seesPlayer && dist === 1) {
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

    if (!seesPlayer && sameCoord(enemy.pos, targetPos)) {
      enemies[i] = { ...enemy, lastSeenPlayerPos: undefined };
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
      targetPos,
      floor.map.width,
      floor.map.height,
      (c: Coord) => {
        const tile = floor.map.tiles[c.y]?.[c.x];
        if (!tile || tile === 'wall') return false;
        if (sameCoord(c, player.pos)) return true;
        return !occupiedKeys.has(`${c.x},${c.y}`);
      },
    );

    const nextStep = path?.[0];
    if (nextStep && !sameCoord(nextStep, player.pos)) {
      const from = enemy.pos;
      const clearedLastSeen =
        !seesPlayer && sameCoord(nextStep, targetPos)
          ? undefined
          : enemies[i]!.lastSeenPlayerPos;
      enemies[i] = {
        ...enemies[i]!,
        pos: nextStep,
        lastSeenPlayerPos: clearedLastSeen,
      };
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

function transitionFloor(
  state: GameState,
  targetFloorDepth: number,
  targetPos: Coord,
): GameStepResult {
  const targetFloor = state.floors[targetFloorDepth - 1];
  if (!targetFloor) {
    return reject('no_stairs', '이동할 수 있는 층이 없습니다.');
  }

  const nextTurn = state.turn + 1;
  const player: Actor = { ...state.player, pos: targetPos };
  const visible = computeFov(targetFloor.map, player.pos, player.fovRadius);
  const updatedTargetFloor: FloorState = {
    ...targetFloor,
    explored: mergeExplored(targetFloor.explored, visible),
  };

  const floors = state.floors.map((f, idx) =>
    idx === targetFloorDepth - 1 ? updatedTargetFloor : f,
  );

  const events: GameEvent[] = [
    {
      type: 'floor_changed',
      fromFloor: state.currentFloor,
      toFloor: targetFloorDepth,
    },
  ];

  return {
    ok: true,
    state: {
      ...state,
      turn: nextTurn,
      currentFloor: targetFloorDepth,
      floors,
      player,
      visible,
      eventLog: [...state.eventLog, ...events],
    },
    events,
  };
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

  const floor = getCurrentFloorState(state);
  const turnEvents: GameEvent[] = [];
  let player = state.player;
  let enemies = [...floor.enemies];
  let groundItems = [...floor.groundItems];

  if (action.type === 'wait') {
    turnEvents.push({ type: 'waited', actorId: player.id });
  } else if (action.type === 'rest_turn') {
    const enemyInSight = enemies.some(
      (e) => e.hp > 0 && Boolean(state.visible[e.pos.y]?.[e.pos.x]),
    );
    if (enemyInSight) {
      return reject('cannot_rest_in_danger', '적이 보이는 상태에서는 휴식할 수 없습니다.');
    }
    if (player.hp >= player.maxHp) {
      return reject('already_full_hp', '이미 체력이 가득 차 있습니다.');
    }
    const healed = Math.min(1, player.maxHp - player.hp);
    player = { ...player, hp: player.hp + healed };
    turnEvents.push({ type: 'rested', actorId: player.id, healed });
  } else if (action.type === 'use_exit' || action.type === 'descend') {
    if (floor.map.exitPos && sameCoord(player.pos, floor.map.exitPos)) {
      const nextTurn = state.turn + 1;
      turnEvents.push({ type: 'victory_escaped', turn: nextTurn });
      return {
        ok: true,
        state: {
          ...state,
          turn: nextTurn,
          status: 'victory',
          eventLog: [...state.eventLog, ...turnEvents],
        },
        events: turnEvents,
      };
    }
    if (
      floor.map.stairsDownPos &&
      sameCoord(player.pos, floor.map.stairsDownPos)
    ) {
      const nextFloor = state.floors[state.currentFloor];
      const destPos = nextFloor?.map.stairsUpPos ?? nextFloor?.map.startPos;
      if (!nextFloor || !destPos) {
        return reject('no_stairs', '아래층으로 이어진 계단이 없습니다.');
      }
      return transitionFloor(state, state.currentFloor + 1, destPos);
    }
    return reject('not_on_exit', '내려가는 계단이나 탈출 계단 위에 있지 않습니다.');
  } else if (action.type === 'ascend') {
    if (
      floor.map.stairsUpPos &&
      sameCoord(player.pos, floor.map.stairsUpPos) &&
      state.currentFloor > 1
    ) {
      const prevFloor = state.floors[state.currentFloor - 2];
      const destPos = prevFloor?.map.stairsDownPos ?? prevFloor?.map.startPos;
      if (!prevFloor || !destPos) {
        return reject('no_stairs', '위층으로 이어진 계단이 없습니다.');
      }
      return transitionFloor(state, state.currentFloor - 1, destPos);
    }
    return reject('no_stairs', '올라가는 계단 위에 있지 않습니다.');
  } else if (action.type === 'pickup') {
    const idx = groundItems.findIndex((g) => sameCoord(g.pos, player.pos));
    if (idx === -1) {
      return reject('no_item_here', '현재 위치에 주울 아이템이 없습니다.');
    }
    if (player.inventory.length >= MAX_INVENTORY_SIZE) {
      return reject('inventory_full', '가방이 가득 찼습니다.');
    }
    const picked = groundItems[idx]!;
    groundItems.splice(idx, 1);
    player = {
      ...player,
      inventory: [...player.inventory, picked.item],
    };
    turnEvents.push({
      type: 'item_picked_up',
      itemId: picked.item.id,
      itemName: picked.item.name,
    });
  } else if (action.type === 'use_item') {
    const idx = player.inventory.findIndex((item) => item.id === action.itemId);
    if (idx === -1) {
      return reject('item_not_found', '가방에서 해당 아이템을 찾을 수 없습니다.');
    }
    const item = player.inventory[idx]!;
    if (item.kind !== 'consumable') {
      return reject('item_not_usable', '사용할 수 없는 아이템입니다.');
    }
    const healAmount = item.healAmount ?? 0;
    const nextHp = Math.min(player.maxHp, player.hp + healAmount);
    const actualHealed = nextHp - player.hp;
    const nextInventory = player.inventory.filter((i) => i.id !== item.id);
    player = {
      ...player,
      hp: nextHp,
      inventory: nextInventory,
    };
    turnEvents.push({
      type: 'item_used',
      itemId: item.id,
      itemName: item.name,
      healed: actualHealed,
    });
  } else if (action.type === 'equip_item') {
    const idx = player.inventory.findIndex((item) => item.id === action.itemId);
    if (idx === -1) {
      return reject('item_not_found', '가방에서 해당 아이템을 찾을 수 없습니다.');
    }
    const item = player.inventory[idx]!;
    if (item.kind !== 'weapon' && item.kind !== 'armor') {
      return reject('item_not_equippable', '장착할 수 없는 아이템입니다.');
    }

    const remainingInventory = player.inventory.filter((i) => i.id !== item.id);
    let nextWeapon: ItemInstance | null = player.equippedWeapon;
    let nextArmor: ItemInstance | null = player.equippedArmor;
    if (item.kind === 'weapon') {
      if (nextWeapon) remainingInventory.push(nextWeapon);
      nextWeapon = item;
    } else {
      if (nextArmor) remainingInventory.push(nextArmor);
      nextArmor = item;
    }

    player = {
      ...player,
      inventory: remainingInventory,
      equippedWeapon: nextWeapon,
      equippedArmor: nextArmor,
    };
    turnEvents.push({
      type: 'item_equipped',
      itemId: item.id,
      itemName: item.name,
      slot: item.kind,
    });
  } else if (action.type === 'drop_item') {
    const idx = player.inventory.findIndex((item) => item.id === action.itemId);
    if (idx === -1) {
      return reject('item_not_found', '가방에서 해당 아이템을 찾을 수 없습니다.');
    }
    const item = player.inventory[idx]!;
    player = {
      ...player,
      inventory: player.inventory.filter((i) => i.id !== item.id),
    };
    groundItems.push({ item, pos: player.pos });
    turnEvents.push({
      type: 'item_dropped',
      itemId: item.id,
      itemName: item.name,
    });
  } else if (action.type === 'move') {
    const dest = offsetCoord(player.pos, action.dir);
    if (!inBounds(floor.map, dest)) {
      return reject('out_of_bounds', '던전 경계 밖으로 이동할 수 없습니다.');
    }
    const destTile = floor.map.tiles[dest.y]?.[dest.x];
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
        player = awardXp(player, target.xpValue ?? 10, turnEvents);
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
  const visible = computeFov(floor.map, player.pos, player.fovRadius);
  const explored = mergeExplored(floor.explored, visible);

  const updatedFloor: FloorState = {
    ...floor,
    enemies,
    groundItems,
    explored,
  };

  const intermediateState: GameState = {
    ...state,
    turn: nextTurn,
    player,
    visible,
    floors: replaceCurrentFloor(state, updatedFloor),
  };

  const enemyOutcome = runEnemyTurns(intermediateState, turnEvents);

  const finalFloor: FloorState = {
    ...updatedFloor,
    enemies: enemyOutcome.enemies,
  };

  const finalState: GameState = {
    ...intermediateState,
    player: enemyOutcome.player,
    status: enemyOutcome.status,
    floors: replaceCurrentFloor(intermediateState, finalFloor),
    eventLog: [...state.eventLog, ...turnEvents],
  };

  return {
    ok: true,
    state: finalState,
    events: turnEvents,
  };
}
