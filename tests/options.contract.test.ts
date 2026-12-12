import { expect, it } from 'vitest';
import { actions, defaults, effectMix, inputCode, rebind } from '../src/adventure/options.ts';

it('바꾼 키의 원래 동작을 중복 실행하지 않으며 모든 동작과 탈출 키를 유지한다', () => {
  const changed = rebind(rebind(defaults(false), 'KeyP', 'KeyI'), 'KeyI', 'KeyJ');
  expect(actions.map(key => inputCode(changed, changed.keys[key]))).toEqual(actions);
  expect(inputCode(changed, 'KeyP')).toBe('');
  expect(inputCode(changed, 'Escape')).toBe('Escape');
  expect(inputCode(changed, 'Space')).toBe('Space');
});

it('동작 감소는 흔들림·입자·타격 정지를 끄고 음량 설정을 보존한다', () => {
  const mix = effectMix({ ...defaults(true), volume: 0 });
  expect(mix.off).toEqual(expect.arrayContaining(['shake', 'sparks', 'stop']));
  expect(mix.volume).toBe(0);
});
