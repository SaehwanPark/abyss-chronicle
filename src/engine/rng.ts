/**
 * 시드 기반 결정적 의사난수 생성기 (Mulberry32 + FNV-1a 시드 해시).
 * 전역 난수(Math.random)를 사용하지 않고 상태를 명시적으로 전달하여
 * 동일한 시드와 입력 시퀀스에 대해 항상 동일한 결과를 보장합니다.
 */

export interface RngState {
  readonly seed: string;
  readonly state: number;
}

/** 문자열 시드를 32비트 부호 없는 정수로 해싱합니다 (FNV-1a). */
function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** 주어진 문자열 시드로 초기 RNG 상태를 생성합니다. */
export function createRng(seed: string): RngState {
  const initialState = hashSeed(seed) || 1;
  return { seed, state: initialState };
}

/** [0, 1) 범위의 실수 난수와 다음 RNG 상태를 반환합니다. */
export function nextFloat(rng: RngState): { value: number; next: RngState } {
  let t = (rng.state + 0x6d2b79f5) | 0;
  const nextState = t >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return {
    value,
    next: { seed: rng.seed, state: nextState },
  };
}

/** [min, max] 범위(양 끝 포함)의 정수 난수와 다음 RNG 상태를 반환합니다. */
export function nextInt(
  rng: RngState,
  min: number,
  max: number,
): { value: number; next: RngState } {
  if (max < min) {
    throw new Error(`Invalid integer range: [${min}, ${max}]`);
  }
  const { value, next } = nextFloat(rng);
  const span = max - min + 1;
  return {
    value: min + Math.floor(value * span),
    next,
  };
}

/** 배열에서 무작위 원소 하나를 선택합니다. */
export function pick<T>(
  rng: RngState,
  items: readonly T[],
): { value: T; next: RngState } {
  if (items.length === 0) {
    throw new Error('Cannot pick from an empty array');
  }
  const { value: index, next } = nextInt(rng, 0, items.length - 1);
  const chosen = items[index];
  if (chosen === undefined) {
    throw new Error('Picked index out of bounds');
  }
  return { value: chosen, next };
}
