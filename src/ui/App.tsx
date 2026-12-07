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
  type Direction,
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

const KEY_TO_DIRECTION: Record<string, Direction> = {
  ArrowUp: 'n',
  KeyW: 'n',
  KeyK: 'n',
  Numpad8: 'n',
  ArrowDown: 's',
  KeyS: 's',
  KeyJ: 's',
  Numpad2: 's',
  ArrowLeft: 'w',
  KeyA: 'w',
  KeyH: 'w',
  Numpad4: 'w',
  ArrowRight: 'e',
  KeyD: 'e',
  KeyL: 'e',
  Numpad6: 'e',
  KeyQ: 'nw',
  KeyY: 'nw',
  Numpad7: 'nw',
  KeyE: 'ne',
  KeyU: 'ne',
  Numpad9: 'ne',
  KeyZ: 'sw',
  KeyB: 'sw',
  Numpad1: 'sw',
  KeyC: 'se',
  KeyN: 'se',
  Numpad3: 'se',
};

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
  const [targetingSkill, setTargetingSkill] = useState<ObservedSkill | null>(
    null,
  );
  const [statusMessage, setStatusMessage] = useState<string>(
    '방향키/WASD 또는 클릭으로 이동하세요. 스킬(1~4), 자동 탐색(O), 휴식(R), 줍기(G)를 사용할 수 있습니다.',
  );
  const [hoverTile, setHoverTile] = useState<Coord | null>(null);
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
  const [helpOpen, setHelpOpen] = useState<boolean>(false);
  const helpBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeHelpBtnRef = useRef<HTMLButtonElement | null>(null);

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

  useEffect(() => {
    if (helpOpen) {
      closeHelpBtnRef.current?.focus();
    } else {
      helpBtnRef.current?.focus();
    }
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
    setTargetingSkill(null);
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
    }

    transitionSeqRef.current += 1;
    isPresentingRef.current = true;
    setLastEvents(result.events);
    setTransitionSeq(transitionSeqRef.current);
  }, []);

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
      setTargetingSkill(null);
      queuedActionRef.current = null;
      autoCursorRef.current = sessionRef.current.createAutoCursor(intent);
      setIsAutoStepping(true);
      if (!isPresentingRef.current) {
        advanceAutoAction();
      }
    },
    [advanceAutoAction],
  );

  const activateSkillSlot = useCallback(
    (skill: ObservedSkill) => {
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
      setTargetingSkill(skill);
      setStatusMessage(
        `[${skill.name}] 타겟팅 모드: 사거리(${skill.range}) 내의 적을 클릭하세요 (Esc로 취소).`,
      );
    },
    [dispatchAction],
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
    setTargetingSkill(null);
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
      setTargetingSkill(null);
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

      if (targetingSkill) {
        dispatchAction({
          type: 'use_skill',
          skillId: targetingSkill.id,
          target: coord,
        });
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
    [observation, targetingSkill, dispatchAction, startAutoAction],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.code === 'Escape') {
        if (helpOpen) {
          e.preventDefault();
          setHelpOpen(false);
          return;
        }
        if (targetingSkill) {
          e.preventDefault();
          setTargetingSkill(null);
          setStatusMessage('스킬 타겟팅을 취소했습니다 (턴 미소비).');
          return;
        }
        if (autoCursorRef.current !== null || queuedActionRef.current !== null) {
          e.preventDefault();
          cancelAutoAction('자동 행동을 취소했습니다.');
          return;
        }
      }

      if (helpOpen) {
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setHelpOpen(true);
        return;
      }

      if (
        e.code === 'Digit1' ||
        e.code === 'Digit2' ||
        e.code === 'Digit3' ||
        e.code === 'Digit4'
      ) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        const skill = observation.skills[idx];
        if (skill) {
          e.preventDefault();
          activateSkillSlot(skill);
        }
        return;
      }

      const dir = KEY_TO_DIRECTION[e.code];
      if (dir) {
        e.preventDefault();
        dispatchAction({ type: 'move', dir });
        return;
      }

      if (e.code === 'Period' || e.code === 'Space' || e.code === 'Numpad5') {
        e.preventDefault();
        dispatchAction({ type: 'wait' });
        return;
      }

      if (e.code === 'KeyO') {
        e.preventDefault();
        handleAutoExplore();
        return;
      }

      if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        handleRest();
        return;
      }

      if (e.code === 'KeyG') {
        e.preventDefault();
        dispatchAction({ type: 'pickup' });
        return;
      }

      if (e.key === '<') {
        e.preventDefault();
        dispatchAction({ type: 'ascend' });
        return;
      }

      if (e.code === 'Enter' || e.key === '>') {
        e.preventDefault();
        dispatchAction({ type: 'descend' });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    helpOpen,
    targetingSkill,
    observation.skills,
    activateSkillSlot,
    cancelAutoAction,
    dispatchAction,
    handleAutoExplore,
    handleRest,
  ]);

  const previewPath = useMemo(() => {
    if (targetingSkill || !hoverTile || observation.status !== 'playing') {
      return [];
    }
    const tile = observation.tiles[hoverTile.y]?.[hoverTile.x];
    if (!tile || tile === 'unknown' || tile === 'wall') return [];
    return findKnownPath(observation, hoverTile) ?? [];
  }, [hoverTile, observation, targetingSkill]);

  const hoverInfo = useMemo(() => {
    if (!hoverTile) return null;
    const tile = observation.tiles[hoverTile.y]?.[hoverTile.x];
    if (!tile || tile === 'unknown') {
      return `(${hoverTile.x}, ${hoverTile.y}) 미탐색`;
    }
    const enemy = observation.visibleEnemies.find((e) =>
      sameCoord(e.pos, hoverTile),
    );
    if (enemy) {
      return `${enemy.name} (HP ${enemy.hp}/${enemy.maxHp}, 공격 ${enemy.attack})`;
    }
    const gItem = observation.visibleGroundItems.find((g) =>
      sameCoord(g.pos, hoverTile),
    );
    if (gItem) {
      return `아이템: ${gItem.item.name} — ${gItem.item.description}`;
    }
    const enc = observation.visibleEncounters.find((e) =>
      sameCoord(e.pos, hoverTile),
    );
    if (enc) {
      return `조우: ${enc.name} — 위로 이동해 상호작용하세요.`;
    }
    if (
      observation.visibleRelicPos &&
      sameCoord(observation.visibleRelicPos, hoverTile)
    ) {
      return `목표 유물: ${observation.relicName} (G 키로 회수)`;
    }
    if (sameCoord(hoverTile, observation.player.pos)) {
      return `${observation.player.name} (현재 위치)`;
    }
    if (tile === 'fire_trap') return '화염 함정 (밟으면 화염 피해 + 화상)';
    if (tile === 'poison_cloud') return '독가스 구름 (밟으면 독 피해 + 중독)';
    if (tile === 'spike_trap') return '가시 함정 (밟으면 물리 피해 + 기절)';
    if (tile === 'stairs_exit') return '탈출 계단 (Enter / > 로 탈출)';
    if (tile === 'stairs_down') return '내려가는 계단 (Enter / > 로 하강)';
    if (tile === 'stairs_up') return '올라가는 계단 (< 로 상승)';
    if (tile === 'wall') return '단단한 석벽';
    return '던전 바닥';
  }, [hoverTile, observation]);

  const hpPct = Math.round(
    (observation.player.hp / observation.player.maxHp) * 100,
  );

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <h1>심연록 · Abyss Chronicle</h1>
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
            onClick={() => setHelpOpen(true)}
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
            animationSpeed={animationSpeed}
            onTileClick={handleTileClick}
            onTileHover={setHoverTile}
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
            <Minimap observation={observation} />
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
                    targetingSkill?.id === skill.id ? 'highlight-btn' : ''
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
                {observation.visibleEnemies.map((enemy) => (
                  <li
                    key={enemy.id}
                    onClick={() => {
                      if (targetingSkill) {
                        dispatchAction({
                          type: 'use_skill',
                          skillId: targetingSkill.id,
                          target: enemy.pos,
                        });
                      }
                    }}
                    style={{ cursor: targetingSkill ? 'crosshair' : 'default' }}
                  >
                    <span>{enemy.name}</span>
                    <span>
                      HP {enemy.hp}/{enemy.maxHp}
                    </span>
                  </li>
                ))}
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

      {helpOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-modal-title"
          onClick={() => setHelpOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="help-modal-title">심연록 플레이 가이드</h2>
              <button
                ref={closeHelpBtnRef}
                type="button"
                onClick={() => setHelpOpen(false)}
              >
                닫기 (Esc)
              </button>
            </div>
            <ul className="help-modal-list">
              <li>
                <strong>목표:</strong> 지하 깊은 곳의 목표 유물(노란 다이아몬드)을 회수한 뒤 탈출 계단(&gt;)으로 생환하세요.
              </li>
              <li>
                <strong>이동 및 공격:</strong> 방향키, WASD, 대각선(QEZC), 또는 마우스로 알려진 타일/적을 클릭하세요.
              </li>
              <li>
                <strong>스킬 및 타겟팅:</strong> 숫자 키 <code>1~4</code> 또는 스킬 버튼 클릭 후 대상을 선택하세요 (<code>Esc</code>로 취소 시 턴 미소비).
              </li>
              <li>
                <strong>편의 기능:</strong> 자동 탐색(<code>O</code>), 안전 휴식(<code>R</code>), 아이템/유물 줍기(<code>G</code>), 대기(<code>Space</code>).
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
