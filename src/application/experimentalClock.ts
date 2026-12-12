import type { ContentPack } from '../content/schema.ts';
import { projectObservation } from './session.ts';
import { computeFov, mergeExplored } from '../engine/fov.ts';
import {
  applyPlayerAction,
  createEnemyTurnState,
  getCurrentFloorState,
  runSingleEnemyTurn,
  settleEnemyConsequences,
} from '../engine/step.ts';
import { offsetCoord, sameCoord, type Direction, type GameState, type RejectionReason } from '../engine/types.ts';

const ENEMY_READY_MS = 600;
const ENEMY_WINDUP_MS = 200;
const ENEMY_RECOVERY_MS = 400;
const MOVE_IMPACT_MS = 100;
const MOVE_RECOVERY_MS = 200;

type EnemySchedule = {
  readonly id: string;
  readonly phase: 'ready' | 'impact';
  readonly at: number;
};
type PendingMove = { readonly dir: Direction; readonly impactAt: number };
type MoveRejection = RejectionReason | 'unavailable' | 'busy' | 'blocked' | 'unsupported';
type TimeRejection = 'invalid_time' | 'time_budget';

/** 실험 전용 권위 상태. 플레이어 관찰에는 적 일정이 포함되지 않는다. */
export interface ExperimentalClockState {
  readonly game: GameState;
  readonly timeMs: number;
  readonly paused: boolean;
  readonly playerReadyAt: number;
  readonly pendingMove: PendingMove | undefined;
  readonly enemies: readonly EnemySchedule[];
}

export function createExperimentalClock(game: GameState): ExperimentalClockState {
  return {
    game,
    timeMs: 0,
    paused: false,
    playerReadyAt: 0,
    pendingMove: undefined,
    enemies: getCurrentFloorState(game).enemies
      .filter((enemy) => enemy.hp > 0)
      .map((enemy) => ({ id: enemy.id, phase: 'ready', at: ENEMY_READY_MS })),
  };
}

/** 현재 공개 관찰만 반환하며 미인지 적과 그 행동 시각을 노출하지 않는다. */
export function observeExperimentalClock(state: ExperimentalClockState, content: ContentPack) {
  const observation = projectObservation(state.game, content);
  return {
    timeMs: state.timeMs,
    paused: state.paused,
    playerReadyAt: state.playerReadyAt,
    pendingMove: Boolean(state.pendingMove),
    observation: {
      ...observation,
      legalActions: state.paused || state.pendingMove || state.timeMs < state.playerReadyAt
        ? []
        : observation.legalActions.filter((entry) => entry.kind === 'move'),
    },
  };
}

export function setExperimentalPaused(state: ExperimentalClockState, paused: boolean): ExperimentalClockState {
  return { ...state, paused };
}

function occupied(state: GameState, dir: Direction): boolean {
  const target = offsetCoord(state.player.pos, dir);
  return getCurrentFloorState(state).enemies.some((enemy) => enemy.hp > 0 && sameCoord(enemy.pos, target));
}

export function submitExperimentalMove(
  state: ExperimentalClockState,
  dir: Direction,
  content: ContentPack,
): { readonly ok: true; readonly state: ExperimentalClockState } | { readonly ok: false; readonly reason: MoveRejection } {
  if (state.paused || state.game.status !== 'playing') return { ok: false, reason: 'unavailable' };
  if (state.pendingMove || state.timeMs < state.playerReadyAt) return { ok: false, reason: 'busy' };
  const target = offsetCoord(state.game.player.pos, dir);
  const isVisible = Boolean(state.game.visible[target.y]?.[target.x]);
  if (isVisible && occupied(state.game, dir)) return { ok: false, reason: 'blocked' };
  const preview = applyPlayerAction(state.game, { type: 'move', dir }, content);
  if ('ok' in preview) return { ok: false, reason: preview.ok ? 'unsupported' : preview.reason };
  if (preview.kind !== 'turn') return { ok: false, reason: 'unsupported' };
  return {
    ok: true,
    state: {
      ...state,
      playerReadyAt: state.timeMs + MOVE_IMPACT_MS + MOVE_RECOVERY_MS,
      pendingMove: { dir, impactAt: state.timeMs + MOVE_IMPACT_MS },
    },
  };
}

function applyMove(state: ExperimentalClockState, content: ContentPack): ExperimentalClockState {
  const pending = state.pendingMove;
  if (!pending) return state;
  const cleared = { ...state, pendingMove: undefined };
  if (occupied(state.game, pending.dir)) return cleared;
  const result = applyPlayerAction(state.game, { type: 'move', dir: pending.dir }, content);
  if ('ok' in result || result.kind !== 'turn') return cleared;
  const visible = computeFov(result.floor.map, result.player.pos, result.player.fovRadius);
  const floor = { ...result.floor, explored: mergeExplored(result.floor.explored, visible) };
  const died = result.player.hp <= 0;
  const nextTurn = state.game.turn + 1;
  const events = died
    ? [...result.events,
        { type: 'actor_died' as const, actorId: result.player.id, actorName: result.player.name, byActorId: 'terrain' },
        { type: 'defeat_slain' as const, turn: nextTurn }]
    : result.events;
  const game: GameState = {
    ...state.game,
    player: result.player,
    rng: result.rng,
    turn: nextTurn,
    status: died ? 'defeat' : state.game.status,
    deathCause: died ? result.deathCause ?? { kind: 'unknown' } : state.game.deathCause,
    relicCollected: result.relicCollected,
    defeatedBossIds: result.defeatedBossIds,
    enhancedFinalChallenge: result.enhancedFinalChallenge,
    pendingBossReward: result.pendingRewards.current,
    pendingMajorRewards: result.pendingRewards.queued.length ? result.pendingRewards.queued : undefined,
    rewardHistory: result.rewardHistory,
    visible,
    floors: state.game.floors.map((entry, index) => index === state.game.currentFloor - 1 ? floor : entry),
    eventLog: [...state.game.eventLog, ...events],
  };
  return { ...cleared, game };
}

function applyEnemy(state: ExperimentalClockState, id: string, content: ContentPack): ExperimentalClockState {
  const phase = createEnemyTurnState(state.game);
  const index = phase.enemies.findIndex((enemy) => enemy.id === id);
  if (index < 0) return state;
  const result = runSingleEnemyTurn(state.game, phase, index, content, 'normal');
  const settled = settleEnemyConsequences(state.game, result.state);
  const game = {
    ...settled.state,
    eventLog: [...state.game.eventLog, ...result.events, ...settled.events],
  };
  const alive = getCurrentFloorState(game).enemies;
  const schedules = state.enemies.filter((entry) => alive.some((enemy) => enemy.id === entry.id));
  for (const enemy of alive) {
    if (!schedules.some((entry) => entry.id === enemy.id)) {
      schedules.push({ id: enemy.id, phase: 'ready', at: state.timeMs + ENEMY_READY_MS });
    }
  }
  return { ...state, game, enemies: schedules, pendingMove: game.status === 'playing' ? state.pendingMove : undefined };
}

/** 논리 시각을 정수 ms로만 전진한다. 같은 시각은 플레이어 효과, 적 효과, 적 준비, ID 순이다. */
export function advanceExperimentalClock(
  initial: ExperimentalClockState,
  targetMs: number,
  content: ContentPack,
): { readonly ok: true; readonly state: ExperimentalClockState } | { readonly ok: false; readonly reason: TimeRejection } {
  if (!Number.isSafeInteger(targetMs) || targetMs < initial.timeMs ||
    targetMs > Number.MAX_SAFE_INTEGER - ENEMY_READY_MS) return { ok: false, reason: 'invalid_time' };
  if (targetMs - initial.timeMs > 60_000) return { ok: false, reason: 'time_budget' };
  if (initial.paused || initial.game.status !== 'playing') return { ok: true, state: initial };
  let state = initial;
  while (state.game.status === 'playing') {
    const candidates = [
      ...(state.pendingMove ? [{ at: state.pendingMove.impactAt, priority: 0, id: '' }] : []),
      ...state.enemies.map((entry) => ({ at: entry.at, priority: entry.phase === 'impact' ? 1 : 2, id: entry.id })),
    ].sort((a, b) => a.at - b.at || a.priority - b.priority || a.id.localeCompare(b.id));
    const next = candidates[0];
    if (!next || next.at > targetMs) break;
    state = { ...state, timeMs: next.at };
    if (next.priority === 0) {
      state = applyMove(state, content);
    } else {
      const schedule = state.enemies.find((entry) => entry.id === next.id);
      if (!schedule) continue;
      const replacement: EnemySchedule = schedule.phase === 'ready'
        ? { ...schedule, phase: 'impact', at: state.timeMs + ENEMY_WINDUP_MS }
        : { ...schedule, phase: 'ready', at: state.timeMs + ENEMY_RECOVERY_MS };
      state = { ...state, enemies: state.enemies.map((entry) => entry.id === next.id ? replacement : entry) };
      if (schedule.phase === 'impact') state = applyEnemy(state, next.id, content);
    }
  }
  return { ok: true, state: state.game.status === 'playing' ? { ...state, timeMs: targetMs } : state };
}
