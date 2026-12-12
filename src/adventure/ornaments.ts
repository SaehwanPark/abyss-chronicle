import type { View } from './crypt.ts';
import { traits } from './threats.ts';

type Block = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit?: boolean, local?: boolean) => void;

/** 장식은 모델 기준 좌표이며 실제 위치·점유와 독립이다. */
export function ornaments(box: Block, enemy: View['visibleEnemies'][number], time: number, preparing: boolean) {
  const { eliteTrait: trait, silhouette, phase, regeneration } = enemy;
  const cycle = time / 850;
  if (trait) {
    const color = traits[trait].tint;
    for (const side of [-1, 1]) {
      box(side * 0.21, 1.23, 0, 0.065, 0.24, 0.09, 0xac5eff, true, true);
      for (let n = 0; n < 4; n++) {
        const t = (n / 4 + cycle) % 1;
        const x = side * (0.36 + Math.sin(t * 6.28) * 0.04);
        const y = 0.22 + t;
        if (trait === 'regenerating') {
          box(x, y, 0, 0.087, 0.026, 0.03, color, true, true);
          box(x, y, 0, 0.026, 0.087, 0.03, color, true, true);
        } else if (trait === 'berserk') {
          box(x, y, 0, 0.049, 0.08 + 0.09 * Math.abs(Math.sin(n + cycle * 4)), 0.05, color, true, true);
        } else if (trait === 'venomous') {
          box(x, 1.45 - y, 0, 0.062, 0.073, 0.062, color, true, true);
          box(x, 1.5 - y, 0, 0.024, 0.048, 0.024, color, true, true);
        } else {
          box(side * 0.37, n * 0.23 + 0.36, 0, 0.11, 0.025, 0.05, color, true, true);
          box(side * 0.42, n * 0.23 + 0.4, 0, 0.025, 0.1, 0.05, color, true, true);
        }
      }
    }
  }
  if (silhouette === 'queen') {
    box(0, 1.15, 0, 0.69, 0.115, 0.63, 0xe874ff, true, true);
    box(0, 1.23, 0, 0.61, 0.13, 0.55, 0x94288b, false, true);
    box(0, 1.31, 0, 0.41, 0.065, 0.38, 0xa83a89, false, true);
    for (const i of [-1, 0, 1]) {
      box(i * 0.19, 1.24, 0.28, 0.074, 0.064, 0.025, 0xffbfdf, true, true);
      if (regeneration === 'active') {
        box(i * 0.26, 0.18 + (cycle + (i + 1) / 3) % 1, 0.21, 0.05, 0.06, 0.05, 0x5effb2, true, true);
      }
    }
  }
  if (silhouette === 'guardian') {
    box(0, 0.68, 0.14, 0.42, 0.33, 0.1, 0x847a66, false, true);
    if (phase >= 2) for (let i = 0; i < 4; i++) {
      box(i % 2 * 0.055, 0.8 - i * 0.08, 0.2, 0.06, 0.09, 0.02, 0xff792e, true, true);
    }
  }
  for (const side of [-1, 1]) {
    if (silhouette === 'overlord') {
      box(side * 0.21, 1.19, 0, 0.08, 0.31, 0.12, 0xe19656, false, true);
      box(side * 0.3, 0.76, 0, 0.15, 0.19, 0.28, 0x82292a, false, true);
    }
    if (enemy.protected) {
      box(side * 0.26, 0.65, 0.24, 0.038, 0.49, 0.03, 0x71ceff, true, true);
      box(side * 0.21, 0.41, 0.24, 0.14, 0.035, 0.03, 0x71ceff, true, true);
    }
    if (preparing) box(side * 0.28, 0.97, 0.14, 0.115, 0.32, 0.13, 0xff5338, true, true);
  }
}
