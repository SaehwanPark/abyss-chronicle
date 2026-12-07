import { z } from 'zod';
import type {
  ContentPack,
  EncounterChoiceDefinition,
  SkillDefinition,
} from '../content/schema.ts';
import {
  chebyshevDistance,
  createNewRun,
  deserializeSave,
  DIRECTION_DELTAS,
  directionBetween,
  DIRECTIONS,
  effectiveAttack,
  effectiveDefense,
  findPath,
  getCurrentFloorState,
  hasLineOfSight,
  inBounds,
  offsetCoord,
  sameCoord,
  serializeSave,
  stepGame,
  type Actor,
  type BiomeKind,
  type Coord,
  type Direction,
  type FloorEncounter,
  type GameAction,
  type GameEvent,
  type GameRejection,
  type GameState,
  type GameStatus,
  type GroundItem,
  type ItemInstance,
  type TileKind,
} from '../engine/index.ts';

/** 관찰 가능한 타일 (미탐색 타일은 'unknown'으로 마스킹됨) */
export type ObservedTile = TileKind | 'unknown';

/** 플레이어에게 허용된 행동 요약 */
export interface LegalActionSummary {
  readonly action: GameAction;
  readonly kind:
    | 'move'
    | 'attack'
    | 'wait'
    | 'rest_turn'
    | 'use_exit'
    | 'descend'
    | 'ascend'
    | 'pickup'
    | 'use_item'
    | 'equip_item'
    | 'drop_item'
    | 'use_skill'
    | 'interact';
  readonly label?: string;
}

export interface ObservedSkill {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly target: SkillDefinition['target'];
  readonly range: number;
  readonly staminaCost: number;
  readonly manaCost: number;
  readonly cooldownRemaining: number;
  readonly usableNow: boolean;
}

/**
 * 플레이어와 동등한 관찰(Observation) 객체.
 */
export interface PlayerObservation {
  readonly version: string;
  readonly contentVersion: string;
  readonly seed: string;
  readonly turn: number;
  readonly status: GameStatus;
  readonly classId: string;
  readonly className: string;
  readonly biome: BiomeKind;
  readonly scenarioName: string;
  readonly relicRequired: boolean;
  readonly relicCollected: boolean;
  readonly relicName: string;
  readonly currentFloor: number;
  readonly totalFloors: number;
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly tiles: readonly (readonly ObservedTile[])[];
  readonly visible: readonly (readonly boolean[])[];
  readonly player: Actor;
  readonly effectiveAttack: number;
  readonly effectiveDefense: number;
  readonly skills: readonly ObservedSkill[];
  readonly visibleEnemies: readonly Actor[];
  readonly visibleGroundItems: readonly GroundItem[];
  readonly visibleEncounters: readonly FloorEncounter[];
  readonly visibleRelicPos: Coord | null;
  readonly itemsHere: readonly ItemInstance[];
  readonly relicHere: boolean;
  readonly encounterHere: FloorEncounter | null;
  readonly encounterChoicesHere: readonly EncounterChoiceDefinition[];
  readonly onExit: boolean;
  readonly onStairs: 'down' | 'up' | 'exit' | null;
  readonly recentEvents: readonly GameEvent[];
  readonly legalActions: readonly LegalActionSummary[];
}

export type SessionActionResult =
  | {
      readonly ok: true;
      readonly observation: PlayerObservation;
      readonly events: readonly GameEvent[];
    }
  | (GameRejection & { readonly observation: PlayerObservation });

export interface MultiStepResult {
  readonly stepsTaken: number;
  readonly stoppedReason:
    | 'arrived'
    | 'new_threat_spotted'
    | 'took_damage'
    | 'item_spotted'
    | 'healed_full'
    | 'fully_explored'
    | 'game_over'
    | 'unreachable'
    | 'rejected'
    | 'step_limit';
  readonly events: readonly GameEvent[];
  readonly observation: PlayerObservation;
}

/** 경계 입력 검증용 Zod 스키마 */
export const GameActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('move'),
    dir: z.enum(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']),
  }),
  z.object({ type: z.literal('wait') }),
  z.object({ type: z.literal('rest_turn') }),
  z.object({ type: z.literal('use_exit') }),
  z.object({ type: z.literal('descend') }),
  z.object({ type: z.literal('ascend') }),
  z.object({ type: z.literal('pickup') }),
  z.object({ type: z.literal('use_item'), itemId: z.string().min(1) }),
  z.object({ type: z.literal('equip_item'), itemId: z.string().min(1) }),
  z.object({ type: z.literal('drop_item'), itemId: z.string().min(1) }),
  z.object({
    type: z.literal('use_skill'),
    skillId: z.string().min(1),
    target: z
      .object({ x: z.number().int(), y: z.number().int() })
      .optional(),
  }),
  z.object({
    type: z.literal('interact'),
    choiceId: z.string().min(1).optional(),
  }),
]);

/** 게임 상태를 플레이어 관찰 객체로 투영합니다 (숨겨진 정보 차단). */
export function projectObservation(
  state: GameState,
  content: ContentPack,
  recentEventLimit = 14,
): PlayerObservation {
  const floor = getCurrentFloorState(state);
  const tiles: ObservedTile[][] = floor.map.tiles.map((row, y) =>
    row.map((tile, x) => (floor.explored[y]?.[x] ? tile : 'unknown')),
  );

  const visibleEnemies = floor.enemies.filter(
    (enemy) =>
      enemy.hp > 0 && Boolean(state.visible[enemy.pos.y]?.[enemy.pos.x]),
  );

  const visibleGroundItems = floor.groundItems.filter((g) =>
    Boolean(floor.explored[g.pos.y]?.[g.pos.x]),
  );

  const visibleEncounters = floor.encounters.filter(
    (enc) => !enc.resolved && Boolean(floor.explored[enc.pos.y]?.[enc.pos.x]),
  );

  const visibleRelicPos =
    floor.relicPos &&
    !state.relicCollected &&
    Boolean(floor.explored[floor.relicPos.y]?.[floor.relicPos.x])
      ? floor.relicPos
      : null;

  const relicHere = Boolean(
    visibleRelicPos && sameCoord(visibleRelicPos, state.player.pos),
  );

  const encounterHere =
    visibleEncounters.find((e) => sameCoord(e.pos, state.player.pos)) ?? null;

  const encounterChoicesHere = encounterHere
    ? (content.encounters.get(encounterHere.defId)?.choices ?? [])
    : [];

  const itemsHere = visibleGroundItems
    .filter((g) => sameCoord(g.pos, state.player.pos))
    .map((g) => g.item);

  const currentTile = tiles[state.player.pos.y]?.[state.player.pos.x];
  const onStairs: PlayerObservation['onStairs'] =
    currentTile === 'stairs_exit'
      ? 'exit'
      : currentTile === 'stairs_down'
        ? 'down'
        : currentTile === 'stairs_up'
          ? 'up'
          : null;

  const onExit = onStairs === 'exit';
  const legalActions: LegalActionSummary[] = [];
  const skills: ObservedSkill[] = [];

  for (const skillId of state.player.skills) {
    const def = content.skills.get(skillId);
    if (!def) continue;
    const cd = state.player.cooldowns[skillId] ?? 0;
    const hasResource =
      state.player.stamina >= def.cost.stamina &&
      state.player.mana >= def.cost.mana;
    skills.push({
      id: def.id,
      name: def.name,
      description: def.description,
      target: def.target,
      range: def.range,
      staminaCost: def.cost.stamina,
      manaCost: def.cost.mana,
      cooldownRemaining: cd,
      usableNow: state.status === 'playing' && cd === 0 && hasResource,
    });
  }

  if (state.status === 'playing') {
    for (const dir of DIRECTIONS) {
      const dest = offsetCoord(state.player.pos, dir);
      if (!inBounds(floor.map, dest)) continue;
      const tile = tiles[dest.y]?.[dest.x];
      if (!tile || tile === 'unknown' || tile === 'wall') continue;

      const enemy = visibleEnemies.find((e) => sameCoord(e.pos, dest));
      if (enemy) {
        legalActions.push({
          action: { type: 'move', dir },
          kind: 'attack',
          label: enemy.name,
        });
      } else {
        legalActions.push({
          action: { type: 'move', dir },
          kind: 'move',
        });
      }
    }

    legalActions.push({ action: { type: 'wait' }, kind: 'wait' });

    if (visibleEnemies.length === 0 && state.player.hp < state.player.maxHp) {
      legalActions.push({ action: { type: 'rest_turn' }, kind: 'rest_turn' });
    }

    for (const sk of skills) {
      if (!sk.usableNow) continue;
      if (sk.target === 'self') {
        legalActions.push({
          action: { type: 'use_skill', skillId: sk.id },
          kind: 'use_skill',
          label: sk.name,
        });
      } else {
        for (const enemy of visibleEnemies) {
          const dist = chebyshevDistance(state.player.pos, enemy.pos);
          if (
            dist <= sk.range &&
            hasLineOfSight(floor.map, state.player.pos, enemy.pos)
          ) {
            legalActions.push({
              action: { type: 'use_skill', skillId: sk.id, target: enemy.pos },
              kind: 'use_skill',
              label: `${sk.name} -> ${enemy.name}`,
            });
          }
        }
      }
    }

    if (itemsHere.length > 0 || relicHere) {
      legalActions.push({
        action: { type: 'pickup' },
        kind: 'pickup',
        label: relicHere ? state.relicName : itemsHere[0]!.name,
      });
    }

    if (encounterHere) {
      for (const ch of encounterChoicesHere) {
        legalActions.push({
          action: { type: 'interact', choiceId: ch.id },
          kind: 'interact',
          label: ch.label,
        });
      }
    }

    for (const item of state.player.inventory) {
      if (item.kind === 'consumable') {
        legalActions.push({
          action: { type: 'use_item', itemId: item.id },
          kind: 'use_item',
          label: item.name,
        });
      } else {
        legalActions.push({
          action: { type: 'equip_item', itemId: item.id },
          kind: 'equip_item',
          label: item.name,
        });
      }
    }

    if (onStairs === 'exit') {
      legalActions.push({ action: { type: 'use_exit' }, kind: 'use_exit' });
    } else if (onStairs === 'down') {
      legalActions.push({ action: { type: 'descend' }, kind: 'descend' });
    } else if (onStairs === 'up') {
      legalActions.push({ action: { type: 'ascend' }, kind: 'ascend' });
    }
  }

  return {
    version: state.version,
    contentVersion: state.contentVersion,
    seed: state.seed,
    turn: state.turn,
    status: state.status,
    classId: state.classId,
    className: state.className,
    biome: floor.biome,
    scenarioName: state.scenarioName,
    relicRequired: state.relicRequired,
    relicCollected: state.relicCollected,
    relicName: state.relicName,
    currentFloor: state.currentFloor,
    totalFloors: state.totalFloors,
    mapWidth: floor.map.width,
    mapHeight: floor.map.height,
    tiles,
    visible: state.visible,
    player: state.player,
    effectiveAttack: effectiveAttack(state.player),
    effectiveDefense: effectiveDefense(state.player, content),
    skills,
    visibleEnemies,
    visibleGroundItems,
    visibleEncounters,
    visibleRelicPos,
    itemsHere,
    relicHere,
    encounterHere,
    encounterChoicesHere,
    onExit,
    onStairs,
    recentEvents: state.eventLog.slice(-recentEventLimit),
    legalActions,
  };
}

/** 알려진(explored) 타일만을 이용해 목표 지점까지의 경로를 계산합니다. */
export function findKnownPath(
  obs: PlayerObservation,
  goal: Coord,
): Coord[] | null {
  return findPath(
    obs.player.pos,
    goal,
    obs.mapWidth,
    obs.mapHeight,
    (c) => {
      const tile = obs.tiles[c.y]?.[c.x];
      if (!tile || tile === 'unknown' || tile === 'wall') return false;
      if (sameCoord(c, goal)) return true;
      return !obs.visibleEnemies.some((e) => sameCoord(e.pos, c));
    },
  );
}

function findNearestExplorationTarget(obs: PlayerObservation): Coord | null {
  const visited = new Set<string>([`${obs.player.pos.x},${obs.player.pos.y}`]);
  const queue: Coord[] = [obs.player.pos];

  while (queue.length > 0) {
    const current = queue.shift()!;
    let touchesUnknown = false;

    for (const dir of DIRECTIONS) {
      const d = DIRECTION_DELTAS[dir];
      const nx = current.x + d.x;
      const ny = current.y + d.y;
      if (nx < 0 || nx >= obs.mapWidth || ny < 0 || ny >= obs.mapHeight) {
        continue;
      }
      if (obs.tiles[ny]?.[nx] === 'unknown') {
        touchesUnknown = true;
        break;
      }
    }

    if (touchesUnknown && !sameCoord(current, obs.player.pos)) {
      return current;
    }

    for (const dir of DIRECTIONS) {
      const d = DIRECTION_DELTAS[dir];
      const nx = current.x + d.x;
      const ny = current.y + d.y;
      if (nx < 0 || nx >= obs.mapWidth || ny < 0 || ny >= obs.mapHeight) {
        continue;
      }
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      const tile = obs.tiles[ny]?.[nx];
      if (!tile || tile === 'unknown' || tile === 'wall') continue;
      if (obs.visibleEnemies.some((e) => e.pos.x === nx && e.pos.y === ny)) {
        continue;
      }
      visited.add(key);
      queue.push({ x: nx, y: ny });
    }
  }

  return null;
}

/**
 * 브라우저, CLI, MCP, 저장소가 공유하는 단일 세션 경계입니다.
 */
/** 해당 턴의 도메인 이벤트에서 플레이어가 실제(>0) 피해를 입었는지 판별합니다. */
export function didPlayerTakeDamage(events: readonly GameEvent[]): boolean {
  return events.some(
    (event) =>
      (event.type === 'attacked' &&
        event.targetId === 'player' &&
        event.damage > 0) ||
      (event.type === 'status_ticked' &&
        event.targetId === 'player' &&
        event.damage > 0) ||
      (event.type === 'terrain_triggered' &&
        event.actorId === 'player' &&
        event.damage > 0),
  );
}

export class GameSession {
  private state: GameState;
  private readonly content: ContentPack;

  constructor(
    seed: string,
    content: ContentPack,
    totalFloors?: number,
    scenarioId = 'crypt_relic',
    classId = 'warrior',
  ) {
    this.content = content;
    this.state = createNewRun(
      seed,
      content,
      totalFloors,
      scenarioId,
      classId,
    );
  }

  public reset(
    seed: string,
    totalFloors?: number,
    scenarioId = 'crypt_relic',
    classId = 'warrior',
  ): PlayerObservation {
    this.state = createNewRun(
      seed,
      this.content,
      totalFloors,
      scenarioId,
      classId,
    );
    return this.observe();
  }

  public observe(): PlayerObservation {
    return projectObservation(this.state, this.content);
  }

  public legalActions(): readonly LegalActionSummary[] {
    return this.observe().legalActions;
  }

  public getEvents(cursor = 0): {
    readonly events: readonly GameEvent[];
    readonly nextCursor: number;
  } {
    const safeCursor = Math.max(
      0,
      Math.min(cursor, this.state.eventLog.length),
    );
    return {
      events: this.state.eventLog.slice(safeCursor),
      nextCursor: this.state.eventLog.length,
    };
  }

  public act(rawAction: unknown): SessionActionResult {
    const parsed = GameActionSchema.safeParse(rawAction);
    if (!parsed.success) {
      return {
        ok: false,
        reason: 'invalid_command',
        message: `잘못된 명령 형식입니다: ${parsed.error.message}`,
        observation: this.observe(),
      };
    }

    const result = stepGame(this.state, parsed.data, this.content);
    if (!result.ok) {
      return {
        ...result,
        observation: this.observe(),
      };
    }

    this.state = result.state;
    return {
      ok: true,
      observation: this.observe(),
      events: result.events,
    };
  }

  public stepTowards(target: Coord, maxSteps = 40): MultiStepResult {
    const collectedEvents: GameEvent[] = [];
    let stepsTaken = 0;

    for (let step = 0; step < maxSteps; step += 1) {
      const obs = this.observe();
      if (obs.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: obs,
        };
      }
      if (sameCoord(obs.player.pos, target)) {
        return {
          stepsTaken,
          stoppedReason: 'arrived',
          events: collectedEvents,
          observation: obs,
        };
      }
      if (
        obs.visibleEnemies.length > 0 &&
        (stepsTaken > 0 || chebyshevDistance(obs.player.pos, target) > 1)
      ) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: obs,
        };
      }

      const path = findKnownPath(obs, target);
      const nextTile = path?.[0];
      if (!nextTile) {
        return {
          stepsTaken,
          stoppedReason: 'unreachable',
          events: collectedEvents,
          observation: obs,
        };
      }

      const dir: Direction | null = directionBetween(obs.player.pos, nextTile);
      if (!dir) {
        return {
          stepsTaken,
          stoppedReason: 'unreachable',
          events: collectedEvents,
          observation: obs,
        };
      }

      const prevEnemyIds = new Set(obs.visibleEnemies.map((e) => e.id));
      const res = this.act({ type: 'move', dir });
      if (!res.ok) {
        return {
          stepsTaken,
          stoppedReason: 'rejected',
          events: collectedEvents,
          observation: res.observation,
        };
      }

      stepsTaken += 1;
      collectedEvents.push(...res.events);

      if (res.observation.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (didPlayerTakeDamage(res.events)) {
        return {
          stepsTaken,
          stoppedReason: 'took_damage',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.visibleEnemies.some((e) => !prevEnemyIds.has(e.id))) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (sameCoord(res.observation.player.pos, target)) {
        return {
          stepsTaken,
          stoppedReason: 'arrived',
          events: collectedEvents,
          observation: res.observation,
        };
      }
    }

    return {
      stepsTaken,
      stoppedReason: 'step_limit',
      events: collectedEvents,
      observation: this.observe(),
    };
  }

  public autoExplore(maxSteps = 80): MultiStepResult {
    const collectedEvents: GameEvent[] = [];
    let stepsTaken = 0;

    for (let step = 0; step < maxSteps; step += 1) {
      const obs = this.observe();
      if (obs.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: obs,
        };
      }
      if (obs.visibleEnemies.length > 0) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: obs,
        };
      }

      const target = findNearestExplorationTarget(obs);
      if (!target) {
        return {
          stepsTaken,
          stoppedReason: 'fully_explored',
          events: collectedEvents,
          observation: obs,
        };
      }

      const path = findKnownPath(obs, target);
      const nextTile = path?.[0];
      if (!nextTile) {
        return {
          stepsTaken,
          stoppedReason: 'unreachable',
          events: collectedEvents,
          observation: obs,
        };
      }

      const dir = directionBetween(obs.player.pos, nextTile);
      if (!dir) {
        return {
          stepsTaken,
          stoppedReason: 'unreachable',
          events: collectedEvents,
          observation: obs,
        };
      }

      const res = this.act({ type: 'move', dir });
      if (!res.ok) {
        return {
          stepsTaken,
          stoppedReason: 'rejected',
          events: collectedEvents,
          observation: res.observation,
        };
      }

      stepsTaken += 1;
      collectedEvents.push(...res.events);

      if (res.observation.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (didPlayerTakeDamage(res.events)) {
        return {
          stepsTaken,
          stoppedReason: 'took_damage',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.visibleEnemies.length > 0) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.itemsHere.length > 0) {
        return {
          stepsTaken,
          stoppedReason: 'item_spotted',
          events: collectedEvents,
          observation: res.observation,
        };
      }
    }

    return {
      stepsTaken,
      stoppedReason: 'step_limit',
      events: collectedEvents,
      observation: this.observe(),
    };
  }

  public rest(maxTurns = 40): MultiStepResult {
    const collectedEvents: GameEvent[] = [];
    let stepsTaken = 0;

    for (let turn = 0; turn < maxTurns; turn += 1) {
      const obs = this.observe();
      if (obs.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: obs,
        };
      }
      if (obs.visibleEnemies.length > 0) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: obs,
        };
      }
      if (obs.player.hp >= obs.player.maxHp) {
        return {
          stepsTaken,
          stoppedReason: 'healed_full',
          events: collectedEvents,
          observation: obs,
        };
      }

      const res = this.act({ type: 'rest_turn' });
      if (!res.ok) {
        return {
          stepsTaken,
          stoppedReason: 'rejected',
          events: collectedEvents,
          observation: res.observation,
        };
      }

      stepsTaken += 1;
      collectedEvents.push(...res.events);

      if (res.observation.status !== 'playing') {
        return {
          stepsTaken,
          stoppedReason: 'game_over',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (didPlayerTakeDamage(res.events)) {
        return {
          stepsTaken,
          stoppedReason: 'took_damage',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.visibleEnemies.length > 0) {
        return {
          stepsTaken,
          stoppedReason: 'new_threat_spotted',
          events: collectedEvents,
          observation: res.observation,
        };
      }
      if (res.observation.player.hp >= res.observation.player.maxHp) {
        return {
          stepsTaken,
          stoppedReason: 'healed_full',
          events: collectedEvents,
          observation: res.observation,
        };
      }
    }

    return {
      stepsTaken,
      stoppedReason: 'step_limit',
      events: collectedEvents,
      observation: this.observe(),
    };
  }

  public exportSave(): string {
    return serializeSave(this.state);
  }

  public loadSave(
    raw: string,
  ):
    | { readonly ok: true; readonly observation: PlayerObservation }
    | { readonly ok: false; readonly message: string } {
    const loaded = deserializeSave(raw);
    if (!loaded.ok) {
      return loaded;
    }
    this.state = loaded.state;
    return { ok: true, observation: this.observe() };
  }

  public exportState(): GameState {
    return this.state;
  }
}
