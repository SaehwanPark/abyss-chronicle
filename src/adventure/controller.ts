import {
  advanceExperimentalClock, claimExperimentalReward, createExperimentalClock, observeExperimentalClock,
  queueClockIntent, setExperimentalPaused, submitClockIntent, type ClockIntent,
} from '../application/experimentalClock.ts';
import { createSound, strikeAt, type Strike, type Mix } from './feel.ts';
import { pickTarget } from './target.ts';
import { getBrowserContentPack } from '../content/browserPack.ts';
import { createNewRun } from '../engine/step.ts';
import { createCrypt, type View } from './crypt.ts';

const headings = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
const step = Math.PI / 4;
const heading = (yaw: number) => (Math.round(yaw / step) % 8 + 8) % 8;
const moves = new Map([['KeyW', 0], ['KeyD', 2], ['KeyS', 4], ['KeyA', 6]]);
export interface Hud {
  view: View;
  facing: number;
  paused: boolean;
  note: string;
  damage: string;
  focus: string;
  phase: string;
  timeMs: number;
}

function interact(view: View): ClockIntent {
  switch (view.onStairs) {
    case 'up': return { kind: 'ascend' };
    case 'down': return { kind: 'descend' };
    case 'exit': return { kind: 'use_exit' };
    default: return { kind: 'pickup' };
  }
}

/** 벽시계의 정수 ms만 엔진에 전달한다. RAF는 확정된 좌표 사이의 그림만 보간한다. */
export function connect(canvas: HTMLCanvasElement, publish: (hud: Hud) => void) {
  const pack = getBrowserContentPack();
  const scene = createCrypt(canvas);
  const query = new URLSearchParams(location.search);
  const lab = query.get('lab') === '1';
  const hero = query.get('hero');
  const sound = createSound();
  let strike: Strike | undefined;
  const demo = hero === 'ranger' || hero === 'pyromancer';
  const chosen = demo || hero === 'rogue' || hero === 'paladin' ? hero : 'warrior';
  const seed = lab ? 'crypt-370' : demo ? 'crypt-1728' : 'travel-1';
  const run = createNewRun(seed, pack, undefined, 'deep_gauntlet', chosen);
  let state = setExperimentalPaused(createExperimentalClock(run), true);
  let snapshot = observeExperimentalClock(state, pack);
  let view = snapshot.observation;
  let yaw = demo && !lab ? 0 : -step, pitch = -0.11;
  let from = view.player.pos, movedAt = -200;
  let damage = '', damageUntil = 0;
  let held = '', note = '시계를 시작하려면 탐험을 선택하세요';
  let last = performance.now();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let mix: Mix = reduced.matches ? { level: 0.35, off: ['shake', 'sparks', 'stop'] } : { level: 1, off: [] };
  const primary = hero === 'ranger' ? 'KeyT' : hero === 'pyromancer' ? 'Digit1' : 'KeyF';
  function target(code: string) {
    if (code === 'KeyF') return pickTarget(view, yaw, 'melee');
    if (code === 'KeyT') return pickTarget(view, yaw, 'shoot');
    return pickTarget(view, yaw, 'skill', view.skills[Number(code.slice(5)) - 1]?.id);
  }
  function show() {
    const enemy = target(primary)?.enemy;
    const focus = enemy ? `${enemy.name} · HP ${enemy.hp}/${enemy.maxHp}` : '';
    const phase = snapshot.pendingMelee || snapshot.pendingRanged ? '준비 중'
      : snapshot.playerReadyAt > state.timeMs ? '회복 중' : '';
    publish({ view, damage: state.timeMs < damageUntil ? damage : '', facing: heading(yaw), paused: state.paused, note, focus, phase, timeMs: state.timeMs });
  }
  function refresh(redraw = true) {
    const old = view;
    const before = snapshot;
    const previous = snapshot.timeMs;
    snapshot = observeExperimentalClock(state, pack);
    view = snapshot.observation;
    strike = strikeAt(before, snapshot, strike);
    if (strike && !before.attack && snapshot.attack) sound.play(strike.family, mix);
    if (strike && before.attack && !snapshot.attack && strike.hits[0]) sound.play(strike.family, mix, strike.hits[0].material);
    const count = snapshot.eventCount - before.eventCount;
    const recent = view.recentEvents.slice(Math.max(0, view.recentEvents.length - count)).reverse();
    const received = recent.find(e => e.type === 'attacked' && e.targetId === view.player.id);
    if (received?.type === 'attacked') {
      damage = `${received.attackerName} · −${received.damage} HP`;
      damageUntil = state.timeMs + 550;
      sound.play('heavy', mix, 'organic');
    }
    const outcome = [snapshot.lastMeleeOutcome, snapshot.lastRangedOutcome].find(hit => hit && hit.timeMs > previous);
    if (outcome) {
      const event = recent.find(e => e.type === 'attacked' && e.attackerId === view.player.id);
      note = outcome.outcome === 'hit' && event?.type === 'attacked'
        ? `${event.targetName} · ${event.damage} 피해`
        : outcome.outcome === 'miss' ? '빗나감' : outcome.outcome === 'interrupted' ? '중단됨' : '명중';
    }
    if (old.currentFloor !== view.currentFloor) {
      from = view.player.pos;
      held = '';
      note = '층 이동 완료';
    } else if (old.player.pos.x !== view.player.pos.x || old.player.pos.y !== view.player.pos.y) {
      from = old.player.pos;
      movedAt = state.timeMs;
    }
    if (view.pendingBossReward || view.status !== 'playing') {
      held = '';
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    }
    if (redraw) scene.update(view);
    show();
  }
  function pause(message = '일시 정지') {
    held = '';
    state = setExperimentalPaused(state, true);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    note = message;
    refresh();
  }
  function submit(intent: ClockIntent) {
    let result = submitClockIntent(state, intent, pack);
    if (!result.ok && result.reason === 'busy') result = queueClockIntent(state, intent, pack);
    if (result.ok) {
      state = result.state;
      note = '';
      return refresh();
    } else note = result.reason === 'busy' ? '행동 중' : '지금은 할 수 없습니다';
    show();
  }
  function look(dx: number, dy: number) {
    const before = heading(yaw);
    const oldTarget = target(primary)?.enemy.id;
    yaw += dx;
    pitch = Math.max(-1.25, Math.min(1.25, pitch + dy));
    if (before !== heading(yaw) || oldTarget !== target(primary)?.enemy.id) show();
  }
  function command(code: string | number) {
    if (typeof code === 'number') {
      const result = claimExperimentalReward(state, code, pack);
      if (result.ok) {
        state = result.state;
        pause('보상 획득');
      }
      return;
    }
    if (view.pendingBossReward || view.status !== 'playing') return;
    if (code === 'Space' || code === 'KeyP') {
      if (!state.paused) return pause();
      if (document.hidden) return;
      sound.start();
      last = performance.now();
      state = setExperimentalPaused(state, false);
      note = '';
      canvas.focus();
      refresh();
      return;
    }
    if (state.paused) return;
    const offset = moves.get(code);
    if (offset !== undefined) {
      const dir = headings[(heading(yaw) + offset) % 8];
      if (dir) submit({ kind: 'move', dir });
    } else if (code === 'Escape') pause();
    else if (code === 'KeyE') submit(interact(view));
    else if (code === 'KeyF' || code === 'KeyT' || code.startsWith('Digit')) {
      const choice = target(code);
      if (choice) submit(choice.intent);
      else {
        note = state.playerReadyAt > state.timeMs ? '행동 중' : '시야와 사거리, 사용 조건을 확인하세요';
        show();
      }
    } else if (code === 'ArrowLeft' || code === 'ArrowRight') look(code === 'ArrowLeft' ? -step : step, 0);
    else if (code === 'ArrowDown' || code === 'ArrowUp') look(0, code === 'ArrowDown' ? -0.15 : 0.15);
  }
  const abort = new AbortController();
  const options = { signal: abort.signal };
  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    if (event.altKey || event.metaKey || event.ctrlKey || event.target instanceof HTMLButtonElement && event.code === 'Space') return;
    if (!moves.has(event.code) && !['Digit1', 'Digit2', 'Digit3', 'KeyT', 'KeyF', 'KeyE', 'KeyP', 'Escape', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    if (!state.paused && moves.has(event.code)) held = event.code;
    command(event.code);
  }, options);
  window.addEventListener('keyup', (event) => { if (held === event.code) held = ''; }, options);
  window.addEventListener('blur', () => pause('포커스 이탈'), options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause('비활성 탭'); }, options);
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== canvas && !state.paused) pause('마우스 잠금 해제');
  }, options);
  document.addEventListener('pointerlockerror', () => { note = '방향키로 시점을 조절하세요'; show(); }, options);
  canvas.addEventListener('click', () => {
    if (state.paused || view.status !== 'playing' || view.pendingBossReward) return;
    if (document.pointerLockElement === canvas) command(primary);
    else canvas.requestPointerLock?.()?.catch(() => { note = '방향키로 시점을 조절하세요'; show(); });
  }, options);
  document.addEventListener('mousemove', (event) => {
    if (document.pointerLockElement === canvas && !state.paused) look(event.movementX * 0.003, -event.movementY * 0.003);
  }, options);
  const timer = window.setInterval(() => {
    if (state.paused || view.pendingBossReward || view.status !== 'playing') return;
    const elapsed = Math.floor(performance.now() - last);
    if (elapsed > 500 || document.hidden) return pause('시간 지연 감지');
    if (elapsed <= 0) return;
    last += elapsed;
    const result = advanceExperimentalClock(state, state.timeMs + elapsed, pack);
    if (!result.ok) return pause('시계 정지');
    const changed = result.state.game !== state.game || state.playerReadyAt > state.timeMs && result.state.timeMs >= state.playerReadyAt;
    state = result.state;
    if (changed) refresh();
    else if (state.timeMs - snapshot.timeMs >= 100) {
      refresh(false);
    }
    if (held && state.timeMs >= state.playerReadyAt) command(held);
  }, 20);
  let frame = 0;
  function draw() {
    const t = reduced.matches ? 1 : Math.min(1, (state.timeMs - movedAt) / 120);
    const p = view.player.pos;
    scene.draw(from.x + (p.x - from.x) * t, from.y + (p.y - from.y) * t, yaw, pitch, view, state.timeMs, mix, strike);
    frame = requestAnimationFrame(draw);
  }
  refresh();
  draw();
  /** 같은 시드에서 2600ms까지 진행한 뒤 단 한 번 공격한다. 정지 캡처도 실제 전이를 사용한다. */
  function replay(freeze: boolean) {
    if (!lab) return;
    sound.start();
    held = '';
    strike = undefined;
    damageUntil = 0;
    yaw = -step;
    pitch = -0.11;
    const ready = advanceExperimentalClock(createExperimentalClock(run), 2600, pack);
    if (!ready.ok) return;
    state = ready.state;
    snapshot = observeExperimentalClock(state, pack);
    view = snapshot.observation;
    from = view.player.pos;
    const choice = target(primary);
    if (!choice) return pause('대상 없음');
    submit(choice.intent);
    last = performance.now();
    const pending = snapshot.attack;
    if (freeze && pending) {
      const result = advanceExperimentalClock(state, pending.impactAt + 55, pack);
      if (!result.ok) return;
      state = setExperimentalPaused(result.state, true);
      refresh();
    }
  }
  return { command, replay, setMix(value: Mix) { mix = value; }, dispose() {
    sound.dispose();
    abort.abort();
    clearInterval(timer);
    cancelAnimationFrame(frame);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    scene.dispose();
  } };
}
