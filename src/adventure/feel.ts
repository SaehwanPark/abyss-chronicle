import type { observeExperimentalClock } from '../application/experimentalClock.ts';

type Frame = ReturnType<typeof observeExperimentalClock>;
type Enemy = Frame['observation']['visibleEnemies'][number];
type Attack = NonNullable<Frame['attack']>;
export type Family = Attack['family'];
export type Material = Enemy['material'];
export const channels = ['stop', 'recoil', 'shake', 'sparks', 'sound', 'flinch'] as const;
export type Channel = typeof channels[number];
export interface Mix {
  readonly level: number;
  readonly volume?: number;
  readonly off: readonly Channel[];
}
/** 실험은 게임 음량 슬라이더와 분리해 처음과 강도 재선택 시 같은 이득을 적용한다. */
export function labMix(reduced: boolean): Mix {
  return reduced ? { level: 0.35, off: ['shake', 'sparks', 'stop'] } : { level: 1, off: [] };
}

export type Strike = Attack & {
  readonly ready: number;
  readonly hits: readonly Enemy[];
  readonly origin: Enemy['pos'];
}

const stopMs = { sword: 55, dagger: 30, heavy: 90, bow: 26, spell: 80 };
export const colors = { sword: 0xffce73, dagger: 0xadefff, heavy: 0xffaa52, bow: 0xffe89c, spell: 0xff682a };
export const frequencies = { bone: 760, metal: 1280, organic: 220, stone: 410, slime: 145, ethereal: 940 };

/** 공개된 피해 사건만 연출한다. 사망한 적은 직전 공개 위치를 사용한다. */
export function strikeAt(before: Frame, after: Frame, active?: Strike): Strike | undefined {
  const { attack, observation: view } = after;
  if (attack) return { ...attack, ready: after.playerReadyAt, hits: [], origin: view.player.pos };
  if (!active || after.timeMs >= active.ready || before.observation.currentFloor !== view.currentFloor) return undefined;
  if (!before.attack) return active;
  if (after.timeMs < active.impactAt) return undefined;
  const events = view.recentEvents.slice(Math.max(0, view.recentEvents.length - (after.eventCount - before.eventCount)));
  const hits: Enemy[] = [];
  if (after.eventCount > before.eventCount) {
    for (const event of events) {
      if (event.type !== 'attacked' || event.attackerId !== view.player.id || hits.some(e => e.id === event.targetId)) continue;
      const enemy = view.visibleEnemies.find(e => e.id === event.targetId) ??
        before.observation.visibleEnemies.find(e => e.id === event.targetId);
      if (enemy) hits.push(enemy);
    }
  }
  return { ...active, hits };
}

/** 공격당 하나의 반동과 국소 정지를 합성한다. 모든 값은 렌더링 전용이다. */
export function pose(strike: Strike, now: number, mix: Mix) {
  const amount = (key: Channel) => mix.off.includes(key) ? 0 : mix.level;
  const impact = now - strike.impactAt;
  const hit = strike.hits.length > 0 && impact >= 0;
  const stop = hit ? Math.min(120, stopMs[strike.family] * amount('stop')) : 0;
  const wind = Math.max(0, (now - strike.start) / (strike.impactAt - strike.start));
  const recovery = Math.min(1, Math.max(0, (impact - stop) / (strike.ready - strike.impactAt - stop)));
  const swing = wind < 0.55 ? -0.32 * Math.sin(wind * Math.PI / 1.1)
    : wind < 1 ? -0.32 + 1.32 * ((wind - 0.55) / 0.45) ** 2
    : (1 - recovery) ** 2 * Math.cos(recovery * 3.8);
  const impulse = hit ? Math.max(0, 1 - Math.max(0, impact - stop) / 170) ** 2 : 0;
  return {
    swing: swing * Math.min(1.25, mix.level),
    kick: impulse * Math.min(1.5, amount('recoil')),
    shake: impulse * Math.min(1.5, amount('shake')) * 0.014,
    flinch: impulse * Math.min(1.5, amount('flinch')) * 0.11,
    count: hit && impact < 260 ? Math.min(32, Math.round(13 * amount('sparks'))) : 0,
    seconds: Math.max(0, impact / 1000),
  };
}

/** 사용자 제스처가 있을 때만 AudioContext를 만들고 동시에 최대 8음만 유지한다. */
export function createSound() {
  let context: AudioContext | undefined;
  const voices = new Set<OscillatorNode>();
  function tone(hz: number, end: number, duration: number, gain: number, type: OscillatorType) {
    if (!context || voices.size >= 8) return;
    const at = context.currentTime;
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(hz, at);
    oscillator.frequency.exponentialRampToValueAtTime(end, at + duration);
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(gain, at + 0.006);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(volume).connect(context.destination);
    voices.add(oscillator);
    oscillator.onended = () => {
      voices.delete(oscillator);
      oscillator.disconnect();
      volume.disconnect();
    };
    oscillator.start(at);
    oscillator.stop(at + duration);
  }
  return {
    start() {
      if (!window.AudioContext) return false;
      try {
        context ??= new AudioContext();
        void context.resume().catch(() => {});
        return true;
      } catch { return false; }
    },
    play(family: Family, mix: Mix, target?: Material) {
      if (mix.off.includes('sound') || mix.volume === 0) return;
      const gain = 0.06 * (mix.volume ?? Math.min(1.4, mix.level));
      const hz = { sword: 350, dagger: 540, heavy: 170, bow: 690, spell: 440 }[family];
      if (!target) return tone(hz, family === 'spell' ? hz * 2 : hz / 3, 0.16, gain, 'triangle');
      const freq = frequencies[target];
      tone(freq, freq * 0.72, target === 'metal' ? 0.28 : 0.1, gain, 'triangle');
      tone(hz / 2, 48, family === 'heavy' ? 0.26 : 0.15, gain * 1.6, 'sine');
      tone(freq * 2.03, freq, 0.065, gain * 0.32, 'square');
    },
    dispose() { void context?.close(); },
  };
}
