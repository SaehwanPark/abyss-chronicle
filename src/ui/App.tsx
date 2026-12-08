import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  didPlayerTakeDamage,
  findKnownPath,
  GameSession,
  type AutoActionCursor,
  type AutoActionIntent,
  type MultiStepStopReason,
  type ObservedSkill,
  type PlayerObservation,
} from '../application/session.ts';
import { getBrowserContentPack } from '../content/browserPack.ts';
import {
  directionBetween,
  sameCoord,
  type Coord,
  type GameAction,
  type GameEvent,
} from '../engine/index.ts';
import { SoundController } from '../platform/audio.ts';
import {
  loadRunFromBrowser,
  saveRunToBrowser,
} from '../platform/storage.ts';
import {
  DungeonCanvas,
  type AnimationSpeed,
} from '../renderer/DungeonCanvas.tsx';
import type { CameraTileBounds } from '../renderer/camera.ts';
import {
  cycleExamineCursor,
  cycleTargetCursor,
  describeTileAt,
  EXAMINE_MODE_HINTS,
  getExamineTargets,
  getInitialTargetCursor,
  LEVEL_MAP_MODE_HINTS,
  moveCursorInBounds,
  PLAY_MODE_HINTS,
  resolveKeyIntent,
  TARGET_MODE_HINTS,
  validateTargetCursor,
  type InteractionMode,
} from './inputMode.ts';
import { LevelMapModal } from './LevelMapModal.tsx';
import { Minimap } from './Minimap.tsx';

function formatEvent(event: GameEvent): string {
  switch (event.type) {
    case 'run_started':
      return `새로운 던전 탐색을 시작했습니다 (시드: ${event.seed}).`;
    case 'moved':
      return event.actorId === 'player'
        ? `(${event.to.x}, ${event.to.y})로 이동했습니다.`
        : `${event.actorId}이(가) 이동했습니다.`;
    case 'waited':
      return '한 턴 대기하며 주변을 살핍니다.';
    case 'rested':
      return `휴식하여 체력을 ${event.healed} 회복했습니다.`;
    case 'attacked':
      return `${event.attackerName}이(가) ${event.targetName}에게 ${event.isRanged ? '원거리 ' : ''}${event.damage}의 피해를 입혔습니다 (남은 HP: ${event.targetHpAfter}).`;
    case 'skill_used':
      return `${event.skillName} 스킬을 사용했습니다!`;
    case 'knocked_back':
      return `${event.targetName}이(가) (${event.to.x}, ${event.to.y})로 밀려났습니다!`;
    case 'status_applied':
      return `${event.targetName}에게 [${event.statusId}] 상태가 ${event.duration}턴간 적용되었습니다.`;
    case 'status_ticked':
      return `${event.targetName}이(가) [${event.statusId}] 효과로 ${event.damage}의 피해를 입었습니다.`;
    case 'status_expired':
      return `[${event.statusId}] 상태가 해제되었습니다.`;
    case 'actor_stunned':
      return `${event.actorName}은(는) 기절하여 행동할 수 없습니다!`;
    case 'terrain_triggered':
      return `${event.actorName}이(가) 위험 지형(${event.terrain})을 밟아 ${event.damage}의 피해를 입었습니다!`;
    case 'actor_died':
      return `${event.actorName}이(가) 쓰러졌습니다!`;
    case 'xp_gained':
      return `경험치 +${event.amount} 획득 (누적 ${event.totalXp}).`;
    case 'leveled_up':
      return `레벨 업! Lv.${event.newLevel} 달성 (최대 HP +${event.maxHpBonus}, 공격력 +${event.attackBonus}, HP/MP/STA 완전 회복).`;
    case 'floor_changed':
      return `지하 ${event.fromFloor}층에서 지하 ${event.toFloor}층으로 이동했습니다.`;
    case 'item_picked_up':
      return `${event.itemName}을(를) 주웠습니다.`;
    case 'item_used':
      return `${event.itemName}을(를) 사용하여 체력을 ${event.healed} 회복했습니다.`;
    case 'item_equipped':
      return `${event.itemName}을(를) 장착했습니다.`;
    case 'item_dropped':
      return `${event.itemName}을(를) 바닥에 내려놓았습니다.`;
    case 'relic_collected':
      return `목표 유물 [${event.relicName}]을(를) 회수했습니다! 이제 탈출 계단으로 향하세요.`;
    case 'encounter_resolved':
      return `[${event.encounterName}] ${event.choiceLabel}`;
    case 'victory_escaped':
      return `승리! ${event.turn}턴 만에 심연의 모든 층을 돌파하고 탈출했습니다.`;
    case 'defeat_slain':
      return `패배... ${event.turn}턴 만에 던전에서 쓰러졌습니다.`;
  }
}

export function App() {
  const contentPack = useMemo(() => getBrowserContentPack(), []);
  const classList = useMemo(
    () => [...contentPack.classes.values()],
    [contentPack],
  );
  const scenarioList = useMemo(
    () => [...contentPack.scenarios.values()],
    [contentPack],
  );
  const [seedInput, setSeedInput] = useState('abyss-0');
  const [selectedClassId, setSelectedClassId] = useState('warrior');
  const [selectedScenarioId, setSelectedScenarioId] = useState('crypt_relic');
  const sessionRef = useRef<GameSession>(
    new GameSession('abyss-0', contentPack, undefined, 'crypt_relic', 'warrior'),
  );
  const [observation, setObservation] = useState<PlayerObservation>(() =>
    sessionRef.current.observe(),
  );
  const [mode, setMode] = useState<InteractionMode>({ kind: 'play' });
  const modeRef = useRef<InteractionMode>(mode);
  const [statusMessage, setStatusMessage] = useState<string>(
    '방향키/WASD 또는 클릭으로 이동하세요. 스킬(1~4), 자동 탐색(O), 휴식(R), 줍기(G)를 사용할 수 있습니다.',
  );
  const [hoverTile, setHoverTile] = useState<Coord | null>(null);
  const [cameraBounds, setCameraBounds] = useState<CameraTileBounds | null>(null);
  const [animationSpeed, setAnimationSpeed] = useState<AnimationSpeed>('normal');
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );
  const [runSeq, setRunSeq] = useState(1);
  const [transitionSeq, setTransitionSeq] = useState(0);
  const [lastEvents, setLastEvents] = useState<readonly GameEvent[]>([]);
  const [isAutoStepping, setIsAutoStepping] = useState(false);
  const transitionSeqRef = useRef(0);
  const isPresentingRef = useRef(false);
  const autoCursorRef = useRef<AutoActionCursor | null>(null);
  const queuedActionRef = useRef<GameAction | null>(null);
  const soundRef = useRef<SoundController>(new SoundController());
  const [muted, setMuted] = useState<boolean>(() => soundRef.current.isMuted());
  const helpBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeHelpBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasHelpOpenRef = useRef(false);

  const transitionMode = useCallback((nextMode: InteractionMode) => {
    if (nextMode.kind !== 'play') {
      autoCursorRef.current = null;
      queuedActionRef.current = null;
      setIsAutoStepping(false);
    }
    modeRef.current = nextMode;
    setMode(nextMode);
  }, []);

  const activeTargetingSkill = useMemo(() => {
    if (mode.kind !== 'target') return null;
    return observation.skills.find((s) => s.id === mode.skillId) ?? null;
  }, [mode, observation.skills]);

  const targetValidation = useMemo(() => {
    if (mode.kind !== 'target' || !activeTargetingSkill) return null;
    return validateTargetCursor(observation, activeTargetingSkill, mode.cursor);
  }, [mode, activeTargetingSkill, observation]);

  const toggleMute = useCallback(() => {
    const next = !soundRef.current.isMuted();
    soundRef.current.setMuted(next);
    setMuted(next);
  }, []);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const helpOpen = mode.kind === 'help';

  useEffect(() => {
    if (helpOpen) {
      closeHelpBtnRef.current?.focus();
    } else if (wasHelpOpenRef.current) {
      helpBtnRef.current?.focus();
    }
    wasHelpOpenRef.current = helpOpen;
  }, [helpOpen]);

  const formatAutoStopMessage = useCallback(
    (
      kind: AutoActionIntent['kind'],
      stoppedReason: MultiStepStopReason,
      stepsTaken: number,
    ): string => {
      if (kind === 'step_towards') {
        if (stoppedReason === 'new_threat_spotted') {
          return stepsTaken === 0
            ? '주변에 적이 있어 원거리 자동 이동을 시작하지 않았습니다.'
            : '새로운 적을 발견하여 이동을 멈췄습니다!';
        }
        if (stoppedReason === 'took_damage') {
          return '공격을 받아 이동을 멈췄습니다!';
        }
        if (stoppedReason === 'unreachable') {
          return '알려진 경로로 도달할 수 없는 위치입니다.';
        }
        if (stepsTaken > 0) {
          return `${stepsTaken}칸 이동했습니다.`;
        }
        return '';
      }
      if (kind === 'auto_explore') {
        if (stoppedReason === 'new_threat_spotted') {
          return '적을 발견하여 자동 탐색을 멈췄습니다!';
        }
        if (stoppedReason === 'item_spotted') {
          return '아이템을 발견하여 멈췄습니다! [줍기 (G)]로 획득하세요.';
        }
        if (stoppedReason === 'fully_explored') {
          return '현재 층의 모든 구역을 탐색했습니다.';
        }
        if (stoppedReason === 'took_damage') {
          return '피해를 입어 자동 탐색을 멈췄습니다!';
        }
        return `자동 탐색 종료 (${stepsTaken}턴 이동).`;
      }
      if (stoppedReason === 'healed_full') {
        return '체력을 모두 회복했습니다.';
      }
      if (stoppedReason === 'new_threat_spotted') {
        return '적이 시야에 나타나 휴식을 중단했습니다!';
      }
      if (stoppedReason === 'took_damage') {
        return '공격을 받아 휴식을 중단했습니다!';
      }
      return `휴식 종료 (${stepsTaken}턴 경과).`;
    },
    [],
  );

  const cancelAutoAction = useCallback((message?: string) => {
    autoCursorRef.current = null;
    queuedActionRef.current = null;
    setIsAutoStepping(false);
    if (message) {
      setStatusMessage(message);
    }
  }, []);

  const executeSingleAction = useCallback((action: GameAction) => {
    const prevEnemyIds = new Set(
      sessionRef.current.observe().visibleEnemies.map((e) => e.id),
    );
    const result = sessionRef.current.act(action);
    setObservation(result.observation);
    transitionMode({ kind: 'play' });
    if (!result.ok) {
      queuedActionRef.current = null;
      setStatusMessage(result.message);
      return;
    }

    soundRef.current.playForEvents(result.events);
    if (
      result.observation.onStairs === 'exit' &&
      result.observation.status === 'playing'
    ) {
      setStatusMessage(
        '탈출 계단 위입니다! Enter / > 키 또는 [던전 탈출] 버튼을 누르세요.',
      );
    } else if (
      result.observation.onStairs === 'down' &&
      result.observation.status === 'playing'
    ) {
      setStatusMessage(
        '내려가는 계단 위입니다! Enter / > 키 또는 [아래층으로]를 누르세요.',
      );
    } else if (result.events.length > 0) {
      const last = result.events[result.events.length - 1];
      if (last) setStatusMessage(formatEvent(last));
    }

    const dangerAppeared =
      result.observation.status !== 'playing' ||
      didPlayerTakeDamage(result.events) ||
      result.observation.visibleEnemies.some((e) => !prevEnemyIds.has(e.id));
    if (dangerAppeared) {
      queuedActionRef.current = null;
      autoCursorRef.current = null;
      setIsAutoStepping(false);
    }

    transitionSeqRef.current += 1;
    isPresentingRef.current = true;
    setLastEvents(result.events);
    setTransitionSeq(transitionSeqRef.current);
  }, [transitionMode]);

  const advanceAutoAction = useCallback(() => {
    const cursor = autoCursorRef.current;
    if (!cursor) {
      setIsAutoStepping(false);
      return;
    }

    const outcome = sessionRef.current.stepAutoAction(cursor);
    if (outcome.events.length > 0) {
      soundRef.current.playForEvents(outcome.events);
    }
    setObservation(outcome.observation);

    if (outcome.done) {
      autoCursorRef.current = null;
      setIsAutoStepping(false);
      const msg = formatAutoStopMessage(
        cursor.intent.kind,
        outcome.stoppedReason,
        outcome.stepsTaken,
      );
      if (msg) setStatusMessage(msg);
      if (outcome.events.length > 0) {
        transitionSeqRef.current += 1;
        isPresentingRef.current = true;
        setLastEvents(outcome.events);
        setTransitionSeq(transitionSeqRef.current);
      }
      return;
    }

    autoCursorRef.current = outcome.cursor;
    transitionSeqRef.current += 1;
    isPresentingRef.current = true;
    setLastEvents(outcome.events);
    setTransitionSeq(transitionSeqRef.current);
  }, [formatAutoStopMessage]);

  const handlePresentationComplete = useCallback(
    (seq: number) => {
      if (seq !== transitionSeqRef.current) return;
      isPresentingRef.current = false;

      if (modeRef.current.kind !== 'play') {
        autoCursorRef.current = null;
        queuedActionRef.current = null;
        setIsAutoStepping(false);
        return;
      }

      const queued = queuedActionRef.current;
      if (queued) {
        queuedActionRef.current = null;
        executeSingleAction(queued);
        return;
      }

      if (autoCursorRef.current) {
        advanceAutoAction();
      }
    },
    [advanceAutoAction, executeSingleAction],
  );

  const dispatchAction = useCallback(
    (action: GameAction) => {
      if (autoCursorRef.current !== null) {
        autoCursorRef.current = null;
        setIsAutoStepping(false);
      }
      if (isPresentingRef.current) {
        queuedActionRef.current = action;
        return;
      }
      executeSingleAction(action);
    },
    [executeSingleAction],
  );

  const startAutoAction = useCallback(
    (intent: AutoActionIntent) => {
      transitionMode({ kind: 'play' });
      queuedActionRef.current = null;
      autoCursorRef.current = sessionRef.current.createAutoCursor(intent);
      setIsAutoStepping(true);
      if (!isPresentingRef.current) {
        advanceAutoAction();
      }
    },
    [advanceAutoAction, transitionMode],
  );

  const activateSkillSlot = useCallback(
    (skill: ObservedSkill) => {
      if (observation.status !== 'playing') return;
      if (!skill.usableNow) {
        setStatusMessage(
          skill.cooldownRemaining > 0
            ? `${skill.name}은(는) ${skill.cooldownRemaining}턴 후 사용 가능합니다.`
            : `${skill.name}을(를) 사용할 자원이 부족합니다.`,
        );
        return;
      }
      if (skill.target === 'self') {
        dispatchAction({ type: 'use_skill', skillId: skill.id });
        return;
      }
      const { cursor, hasValidTarget } = getInitialTargetCursor(observation, skill);
      transitionMode({ kind: 'target', skillId: skill.id, cursor });
      setStatusMessage(
        hasValidTarget
          ? `[${skill.name}] 타겟팅 (사거리 ${skill.range}): 방향키/Tab 선택, Enter/클릭 시전, Esc 취소`
          : `[${skill.name}] 사거리(${skill.range}) 내 유효한 적이 없습니다. 방향키로 확인하거나 Esc로 취소하세요 (턴 미소비).`,
      );
    },
    [dispatchAction, observation, transitionMode],
  );

  const confirmTargetAt = useCallback(
    (coord: Coord) => {
      if (!activeTargetingSkill) return;
      const check = validateTargetCursor(observation, activeTargetingSkill, coord);
      if (!check.valid) {
        setStatusMessage(check.reason);
        return;
      }
      dispatchAction({
        type: 'use_skill',
        skillId: activeTargetingSkill.id,
        target: coord,
      });
    },
    [activeTargetingSkill, dispatchAction, observation],
  );

  const handleAutoExplore = useCallback(() => {
    startAutoAction({ kind: 'auto_explore', maxSteps: 80 });
  }, [startAutoAction]);

  const handleRest = useCallback(() => {
    startAutoAction({ kind: 'rest', maxSteps: 40 });
  }, [startAutoAction]);

  const handleSave = useCallback(() => {
    const ok = saveRunToBrowser(sessionRef.current.exportSave());
    setStatusMessage(
      ok
        ? `현재 진행 상태를 브라우저에 저장했습니다 (턴 ${observation.turn}).`
        : '저장에 실패했습니다.',
    );
  }, [observation.turn]);

  const handleLoad = useCallback(() => {
    const raw = loadRunFromBrowser();
    if (!raw) {
      setStatusMessage('저장된 게임 데이터가 없습니다.');
      return;
    }
    const res = sessionRef.current.loadSave(raw);
    if (!res.ok) {
      setStatusMessage(res.message);
      return;
    }
    cancelAutoAction();
    isPresentingRef.current = false;
    transitionSeqRef.current = 0;
    setLastEvents([]);
    setTransitionSeq(0);
    setRunSeq((s) => s + 1);
    transitionMode({ kind: 'play' });
    setObservation(res.observation);
    setSeedInput(res.observation.seed);
    setStatusMessage(
      `저장된 게임을 불러왔습니다 (지하 ${res.observation.currentFloor}층, 턴 ${res.observation.turn}).`,
    );
  }, [cancelAutoAction]);

  const handleNewRun = useCallback(
    (
      nextSeed: string,
      nextClassId = selectedClassId,
      nextScenarioId = selectedScenarioId,
    ) => {
      const cleanSeed = nextSeed.trim() || 'abyss-0';
      cancelAutoAction();
      isPresentingRef.current = false;
      transitionSeqRef.current = 0;
      setLastEvents([]);
      setTransitionSeq(0);
      setRunSeq((s) => s + 1);
      setSeedInput(cleanSeed);
      transitionMode({ kind: 'play' });
      const obs = sessionRef.current.reset(
        cleanSeed,
        undefined,
        nextScenarioId,
        nextClassId,
      );
      setObservation(obs);
      setHoverTile(null);
      setStatusMessage(
        `[${obs.className}] 시드 "${cleanSeed}"로 [${obs.scenarioName}]을(를) 시작했습니다.`,
      );
    },
    [selectedClassId, selectedScenarioId, cancelAutoAction],
  );

  const handleTileClick = useCallback(
    (coord: Coord) => {
      if (observation.status !== 'playing') return;

      if (mode.kind === 'target') {
        confirmTargetAt(coord);
        return;
      }

      if (mode.kind !== 'play') {
        return;
      }

      if (sameCoord(coord, observation.player.pos)) {
        if (observation.itemsHere.length > 0 || observation.relicHere) {
          dispatchAction({ type: 'pickup' });
        } else if (
          observation.onStairs === 'exit' ||
          observation.onStairs === 'down'
        ) {
          dispatchAction({ type: 'descend' });
        } else if (observation.onStairs === 'up') {
          dispatchAction({ type: 'ascend' });
        } else {
          dispatchAction({ type: 'wait' });
        }
        return;
      }

      const adjDir = directionBetween(observation.player.pos, coord);
      if (adjDir) {
        dispatchAction({ type: 'move', dir: adjDir });
        return;
      }

      startAutoAction({ kind: 'step_towards', target: coord, maxSteps: 40 });
    },
    [observation, mode.kind, confirmTargetAt, dispatchAction, startAutoAction],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const intent = resolveKeyIntent(mode, {
        code: e.code,
        key: e.key,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        repeat: e.repeat,
        isComposing: e.isComposing,
        keyCode: e.keyCode,
        targetTagName: targetEl?.tagName ?? null,
      });

      if (intent.kind === 'none') {
        return;
      }

      e.preventDefault();

      switch (intent.kind) {
        case 'close_help':
          if (mode.kind === 'help') {
            transitionMode(mode.returnMode);
          }
          break;
        case 'open_help':
          transitionMode({ kind: 'help', returnMode: mode });
          break;
        case 'cancel':
          if (mode.kind === 'target') {
            transitionMode({ kind: 'play' });
            setStatusMessage('스킬 타겟팅을 취소했습니다 (턴 미소비).');
          } else if (mode.kind === 'examine') {
            transitionMode({ kind: 'play' });
            setStatusMessage('관찰 모드를 종료하고 플레이어로 복귀했습니다 (0턴).');
          } else if (mode.kind === 'level_map') {
            transitionMode({ kind: 'play' });
            setStatusMessage('전체 지도를 닫았습니다 (0턴).');
          } else if (
            autoCursorRef.current !== null ||
            queuedActionRef.current !== null
          ) {
            cancelAutoAction('자동 행동을 취소했습니다.');
          }
          break;
        case 'open_examine': {
          const targets = getExamineTargets(observation);
          const initial = targets[0] ?? observation.player.pos;
          transitionMode({ kind: 'examine', cursor: initial });
          setStatusMessage(
            `관찰 모드 (0턴): 방향키 이동, Tab 대상 순환, Esc 복귀 — ${describeTileAt(observation, initial)}`,
          );
          break;
        }
        case 'open_level_map':
          transitionMode({ kind: 'level_map', cursor: observation.player.pos });
          setStatusMessage('전체 지도 모드 (0턴): 방향키/클릭 선택, Enter 안전 이동, Esc 닫기');
          break;
        case 'move_cursor':
          if (
            mode.kind === 'target' ||
            mode.kind === 'examine' ||
            mode.kind === 'level_map'
          ) {
            const nextCursor = moveCursorInBounds(
              mode.cursor,
              intent.dir,
              observation.mapWidth,
              observation.mapHeight,
            );
            transitionMode({ ...mode, cursor: nextCursor });
            if (mode.kind === 'examine') {
              setStatusMessage(
                `관찰 (${nextCursor.x}, ${nextCursor.y}): ${describeTileAt(observation, nextCursor)}`,
              );
            }
          }
          break;
        case 'cycle_examine':
          if (mode.kind === 'examine') {
            const nextCursor = cycleExamineCursor(
              observation,
              mode.cursor,
              intent.delta,
            );
            if (nextCursor) {
              transitionMode({ kind: 'examine', cursor: nextCursor });
              setStatusMessage(
                `관찰 (${nextCursor.x}, ${nextCursor.y}): ${describeTileAt(observation, nextCursor)}`,
              );
            } else {
              setStatusMessage('현재 시야 내에 관찰할 주요 대상이 없습니다.');
            }
          }
          break;
        case 'confirm_level_map':
          if (mode.kind === 'level_map') {
            const dest = mode.cursor;
            const tile = observation.tiles[dest.y]?.[dest.x];
            if (!tile || tile === 'unknown' || tile === 'wall') {
              setStatusMessage('탐색된 이동 가능 타일만 목적지로 지정할 수 있습니다.');
              break;
            }
            const path = findKnownPath(observation, dest);
            if (!path || path.length === 0) {
              setStatusMessage('알려진 안전한 경로로 도달할 수 없는 위치입니다.');
              break;
            }
            transitionMode({ kind: 'play' });
            startAutoAction({ kind: 'step_towards', target: dest, maxSteps: 60 });
          }
          break;
        case 'cycle_target':
          if (mode.kind === 'target' && activeTargetingSkill) {
            const nextCursor = cycleTargetCursor(
              observation,
              activeTargetingSkill,
              mode.cursor,
              intent.delta,
            );
            if (nextCursor) {
              transitionMode({ ...mode, cursor: nextCursor });
            } else {
              setStatusMessage(
                `[${activeTargetingSkill.name}] 사거리(${activeTargetingSkill.range}) 내 유효한 적이 없습니다.`,
              );
            }
          }
          break;
        case 'confirm_target':
          if (mode.kind === 'target') {
            confirmTargetAt(mode.cursor);
          }
          break;
        case 'activate_skill': {
          const skill = observation.skills[intent.slotIndex];
          if (skill) {
            activateSkillSlot(skill);
          }
          break;
        }
        case 'auto_explore':
          handleAutoExplore();
          break;
        case 'rest':
          handleRest();
          break;
        case 'game_action':
          dispatchAction(intent.action);
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    mode,
    observation,
    activeTargetingSkill,
    transitionMode,
    cancelAutoAction,
    confirmTargetAt,
    activateSkillSlot,
    handleAutoExplore,
    handleRest,
    dispatchAction,
  ]);

  const previewPath = useMemo(() => {
    if (mode.kind !== 'play' || !hoverTile || observation.status !== 'playing') {
      return [];
    }
    const tile = observation.tiles[hoverTile.y]?.[hoverTile.x];
    if (!tile || tile === 'unknown' || tile === 'wall') return [];
    return findKnownPath(observation, hoverTile) ?? [];
  }, [hoverTile, observation, mode.kind]);

  const hoverInfo = useMemo(() => {
    if (mode.kind === 'examine') {
      return `관찰 (${mode.cursor.x}, ${mode.cursor.y}): ${describeTileAt(observation, mode.cursor)}`;
    }
    if (!hoverTile) return null;
    return describeTileAt(observation, hoverTile);
  }, [hoverTile, mode, observation]);

  const hpPct = Math.round(
    (observation.player.hp / observation.player.maxHp) * 100,
  );

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <h1>굴마실 · Gulmasil</h1>
          <span className="version-badge">v{observation.version}</span>
          <span className="floor-badge">
            지하 {observation.currentFloor} / {observation.totalFloors}층
          </span>
        </div>
        <form
          className="seed-form"
          onSubmit={(e) => {
            e.preventDefault();
            handleNewRun(seedInput);
          }}
        >
          <label htmlFor="class-select">직업</label>
          <select
            id="class-select"
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
          >
            {classList.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>
          <label htmlFor="scenario-select">시나리오</label>
          <select
            id="scenario-select"
            value={selectedScenarioId}
            onChange={(e) => setSelectedScenarioId(e.target.value)}
          >
            {scenarioList.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name}
              </option>
            ))}
          </select>
          <label htmlFor="seed-input">시드</label>
          <input
            id="seed-input"
            type="text"
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value)}
          />
          <button type="submit">새 런</button>
          <button
            type="button"
            onClick={() =>
              handleNewRun(`abyss-${Math.floor(Math.random() * 10000)}`)
            }
          >
            무작위
          </button>
          <button type="button" onClick={handleSave}>
            저장
          </button>
          <button type="button" onClick={handleLoad}>
            불러오기
          </button>
          <button type="button" onClick={toggleMute} aria-pressed={muted}>
            {muted ? '음소거됨' : '소리 켜짐'}
          </button>
          <button
            ref={helpBtnRef}
            type="button"
            onClick={() => transitionMode({ kind: 'help', returnMode: mode })}
          >
            도움말 (?)
          </button>
        </form>
      </header>

      <main className="game-layout">
        <section className="viewport-panel">
          <div className="status-banner" role="status" aria-live="polite">
            {statusMessage}
          </div>
          <DungeonCanvas
            observation={observation}
            sceneKey={`run-${runSeq}-f${observation.currentFloor}`}
            transitionSeq={transitionSeq}
            lastEvents={lastEvents}
            isAutoStepping={isAutoStepping}
            reducedMotion={reducedMotion}
            previewPath={previewPath}
            hoverTile={hoverTile}
            targetCursor={
              mode.kind === 'target' || mode.kind === 'examine'
                ? mode.cursor
                : null
            }
            targetRange={
              mode.kind === 'target' && activeTargetingSkill
                ? activeTargetingSkill.range
                : null
            }
            targetValid={
              mode.kind === 'examine' ? true : (targetValidation?.valid ?? false)
            }
            cameraFocusTile={
              mode.kind === 'examine' || mode.kind === 'target'
                ? mode.cursor
                : null
            }
            animationSpeed={animationSpeed}
            onTileClick={handleTileClick}
            onTileHover={setHoverTile}
            onCameraChange={setCameraBounds}
            onPresentationComplete={handlePresentationComplete}
          />
          <div className="viewport-footer">
            <span>
              {hoverInfo ?? '타일 위에 마우스를 올리면 정보를 표시합니다.'}
            </span>
            <div className="anim-controls">
              <span>애니메이션:</span>
              {(['normal', 'fast', 'instant'] as const).map((speed) => (
                <button
                  key={speed}
                  type="button"
                  className={animationSpeed === speed ? 'active' : ''}
                  onClick={() => setAnimationSpeed(speed)}
                >
                  {speed === 'normal'
                    ? '보통'
                    : speed === 'fast'
                      ? '빠름'
                      : '끄기'}
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside className="hud-panel">
          <div className="hud-card">
            <h2>미니맵</h2>
            <Minimap observation={observation} cameraBounds={cameraBounds} />
          </div>

          <div className="hud-card">
            <h2>시나리오 목표</h2>
            <p className="muted" style={{ marginBottom: 6 }}>
              {observation.scenarioName}
            </p>
            {observation.relicRequired && (
              <div className="stat-row">
                <span>
                  {observation.relicCollected ? '☑' : '☐'} {observation.relicName} 회수
                </span>
                <strong>{observation.relicCollected ? '완료' : '지하 3층'}</strong>
              </div>
            )}
            <div className="stat-row">
              <span>{observation.status === 'victory' ? '☑' : '☐'} 탈출 계단 생환</span>
              <strong>{observation.status === 'victory' ? '완료' : '진행 중'}</strong>
            </div>
          </div>

          {observation.encounterHere && (
            <div className="hud-card" style={{ borderColor: 'var(--accent)' }}>
              <h2>조우: {observation.encounterHere.name}</h2>
              <p className="muted" style={{ marginBottom: 8 }}>
                {observation.encounterHere.description}
              </p>
              <div className="skill-list">
                {observation.encounterChoicesHere.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    className="highlight-btn"
                    disabled={observation.status !== 'playing'}
                    onClick={() =>
                      dispatchAction({ type: 'interact', choiceId: ch.id })
                    }
                  >
                    {ch.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="hud-card">
            <h2>
              {observation.className} (Lv.{observation.player.level})
            </h2>
            <div className="stat-row">
              <span>체력 (HP)</span>
              <strong>
                {observation.player.hp} / {observation.player.maxHp}
              </strong>
            </div>
            <div className="hp-bar-track" aria-hidden="true">
              <div className="hp-bar-fill" style={{ width: `${hpPct}%` }} />
            </div>
            <div className="stat-row">
              <span>스태미나 / 마나</span>
              <strong>
                ST {observation.player.stamina}/{observation.player.maxStamina}{' '}
                · MP {observation.player.mana}/{observation.player.maxMana}
              </strong>
            </div>
            <div className="stat-row">
              <span>공격 / 방어</span>
              <strong>
                {observation.effectiveAttack} / {observation.effectiveDefense}
              </strong>
            </div>
            <div className="stat-row">
              <span>경험치 (XP)</span>
              <strong>
                {observation.player.xp} / {observation.player.nextLevelXp}
              </strong>
            </div>
            {observation.player.statuses.length > 0 && (
              <div className="status-pills">
                {observation.player.statuses.map((st) => (
                  <span key={st.statusId} className="status-pill">
                    {contentPack.statuses.get(st.statusId)?.name ?? st.statusId}{' '}
                    ({st.remainingTurns})
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="hud-card">
            <h2>스킬 (단축키 1~4)</h2>
            <div className="skill-list">
              {observation.skills.map((skill, idx) => (
                <button
                  key={skill.id}
                  type="button"
                  className={
                    activeTargetingSkill?.id === skill.id ? 'highlight-btn' : ''
                  }
                  disabled={!skill.usableNow}
                  title={skill.description}
                  onClick={() => activateSkillSlot(skill)}
                >
                  <span>
                    [{idx + 1}] {skill.name}
                  </span>
                  <span className="muted">
                    {skill.cooldownRemaining > 0
                      ? `쿨 ${skill.cooldownRemaining}턴`
                      : skill.staminaCost > 0
                        ? `ST ${skill.staminaCost}`
                        : `MP ${skill.manaCost}`}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="hud-card">
            <h2>행동 제어</h2>
            <div className="action-buttons">
              <button
                type="button"
                disabled={observation.status !== 'playing'}
                onClick={handleAutoExplore}
              >
                자동 탐색 (O)
              </button>
              <button
                type="button"
                disabled={
                  observation.status !== 'playing' ||
                  observation.visibleEnemies.length > 0 ||
                  observation.player.hp >= observation.player.maxHp
                }
                onClick={handleRest}
              >
                휴식 (R)
              </button>
              <button
                type="button"
                disabled={observation.status !== 'playing'}
                onClick={() => dispatchAction({ type: 'wait' })}
              >
                대기 (Space)
              </button>
              <button
                type="button"
                disabled={
                  observation.status !== 'playing' ||
                  (observation.itemsHere.length === 0 && !observation.relicHere)
                }
                className={
                  observation.itemsHere.length > 0 || observation.relicHere
                    ? 'highlight-btn'
                    : ''
                }
                onClick={() => dispatchAction({ type: 'pickup' })}
              >
                {observation.relicHere ? '유물 회수 (G)' : '줍기 (G)'}
              </button>
              {(observation.onStairs === 'down' ||
                observation.onStairs === 'exit') && (
                <button
                  type="button"
                  className="highlight-btn"
                  disabled={observation.status !== 'playing'}
                  onClick={() => dispatchAction({ type: 'descend' })}
                >
                  {observation.onStairs === 'exit'
                    ? '던전 탈출 (>)'
                    : '아래층으로 (>)'}
                </button>
              )}
            </div>
          </div>

          <div className="hud-card">
            <h2>가방 ({observation.player.inventory.length}/12)</h2>
            {observation.player.inventory.length === 0 ? (
              <p className="muted">가방이 비어 있습니다.</p>
            ) : (
              <ul className="inventory-list">
                {observation.player.inventory.map((item) => (
                  <li key={item.id}>
                    <span title={item.description}>{item.name}</span>
                    <div className="inv-actions">
                      <button
                        type="button"
                        disabled={observation.status !== 'playing'}
                        onClick={() =>
                          dispatchAction(
                            item.kind === 'consumable'
                              ? { type: 'use_item', itemId: item.id }
                              : { type: 'equip_item', itemId: item.id },
                          )
                        }
                      >
                        {item.kind === 'consumable' ? '사용' : '장착'}
                      </button>
                      <button
                        type="button"
                        disabled={observation.status !== 'playing'}
                        onClick={() =>
                          dispatchAction({ type: 'drop_item', itemId: item.id })
                        }
                      >
                        버리기
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="hud-card">
            <h2>시야 내 적 ({observation.visibleEnemies.length})</h2>
            {observation.visibleEnemies.length === 0 ? (
              <p className="muted">현재 시야에 적이 없습니다.</p>
            ) : (
              <ul className="enemy-list">
                {observation.visibleEnemies.map((enemy) => {
                  const isTargeted =
                    mode.kind === 'target' && sameCoord(enemy.pos, mode.cursor);
                  return (
                    <li
                      key={enemy.id}
                      onClick={() => {
                        if (mode.kind === 'target') {
                          confirmTargetAt(enemy.pos);
                        }
                      }}
                      style={{
                        cursor: mode.kind === 'target' ? 'crosshair' : 'default',
                        outline: isTargeted ? '1px solid var(--accent)' : undefined,
                        background: isTargeted
                          ? 'rgba(136, 192, 208, 0.16)'
                          : undefined,
                      }}
                    >
                      <span>
                        {isTargeted ? '▶ ' : ''}
                        {enemy.name}
                      </span>
                      <span>
                        HP {enemy.hp}/{enemy.maxHp}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="hud-card log-card">
            <h2>전투 및 탐색 기록</h2>
            <ul className="event-log">
              {[...observation.recentEvents].reverse().map((ev, idx) => (
                <li key={`${observation.turn}-${idx}`}>{formatEvent(ev)}</li>
              ))}
            </ul>
          </div>
        </aside>
      </main>

      {mode.kind === 'level_map' && (
        <LevelMapModal
          observation={observation}
          cursor={mode.cursor}
          onSelectCursor={(coord) =>
            transitionMode({ kind: 'level_map', cursor: coord })
          }
          onConfirmTravel={(coord) => {
            transitionMode({ kind: 'play' });
            startAutoAction({ kind: 'step_towards', target: coord, maxSteps: 60 });
          }}
          onClose={() => {
            transitionMode({ kind: 'play' });
            setStatusMessage('전체 지도를 닫았습니다 (0턴).');
          }}
        />
      )}

      {mode.kind === 'help' && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-modal-title"
          onClick={() => transitionMode(mode.returnMode)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="help-modal-title">
                {mode.returnMode.kind === 'target'
                  ? '타겟팅 모드 도움말'
                  : mode.returnMode.kind === 'examine'
                    ? '관찰 모드 도움말'
                    : mode.returnMode.kind === 'level_map'
                      ? '전체 지도 도움말'
                      : '굴마실 플레이 가이드'}
              </h2>
              <button
                ref={closeHelpBtnRef}
                type="button"
                onClick={() => transitionMode(mode.returnMode)}
              >
                닫기 (Esc)
              </button>
            </div>
            <ul className="help-modal-list">
              {(mode.returnMode.kind === 'target'
                ? TARGET_MODE_HINTS
                : mode.returnMode.kind === 'examine'
                  ? EXAMINE_MODE_HINTS
                  : mode.returnMode.kind === 'level_map'
                    ? LEVEL_MAP_MODE_HINTS
                    : PLAY_MODE_HINTS
              ).map((hint) => (
                <li key={hint.keys}>
                  <code>{hint.keys}</code> — {hint.label}
                </li>
              ))}
              <li>
                <strong>목표:</strong> 지하 깊은 곳의 목표 유물(노란 다이아몬드)을 회수한 뒤 탈출 계단(&gt;)으로 생환하세요.
              </li>
              <li>
                <strong>전술 팁:</strong> 방패 밀치기 등으로 적을 화염/독/가시 함정에 밀어넣으면 큰 이점을 얻을 수 있습니다.
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
