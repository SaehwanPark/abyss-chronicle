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

/** 비인간형은 독립된 몸체를 그린다. 직업 장식과 보스는 공통 몸체를 이어서 그린다. */
export function creature(box: Block, shape: View['visibleEnemies'][number]['silhouette']): boolean {
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number, glow = false) =>
    box(x, y, z, w, h, d, tint, glow, true);
  const eyes = (y: number, z: number, tint: number) => {
    for (const side of [-1, 1]) part(side * 0.09, y, z, 0.07, 0.046, 0.04, tint, true);
  };
  switch (shape) {
    case 'spider':
      part(0, .34, -.13, .39, .37, .42, 0x452948);
      part(0, .38, -.18, .42, .1, .12, 0xbd4260);
      part(0, .26, .18, .32, .24, .25, 0x362838);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const z = i * .16 - .25;
          part(side * .26, .28, z, .23, .07, .07, 0x693957);
          part(side * .38, .14, z, .065, .28, .07, 0x412c46);
        }
        part(side * .07, .16, .32, .04, .13, .05, 0xeedcbb);
      }
      eyes(.3, .31, 0xff5134);
      return true;
    case 'cap':
      part(0, .32, 0, .28, .64, .28, 0xd9d0ae);
      part(0, .68, 0, .76, .16, .72, 0x66307e);
      part(0, .82, 0, .57, .15, .54, 0xa05db2);
      part(0, .93, 0, .32, .09, .34, 0x93ef94, true);
      for (const x of [-.22, .08, .25]) part(x, .7, .36, .08, .07, .04, 0xcbffa7, true);
      eyes(.45, .15, 0x451d48);
      return true;
    case 'ooze':
      part(0, .14, 0, .74, .27, .7, 0x168574);
      part(0, .39, 0, .56, .26, .55, 0x39bd90);
      part(-.06, .56, 0, .33, .09, .38, 0x67ddae);
      part(.18, .45, .28, .08, .06, .03, 0xd4ffe9, true);
      eyes(.33, .28, 0xd7ff93);
      return true;
    case 'beast':
      part(0, .46, 0, .53, .4, .69, 0x513a69);
      part(0, .58, .3, .36, .29, .25, 0x74508d);
      for (const side of [-1, 1]) {
        for (const z of [-.21, .21]) part(side * .19, .17, z, .14, .35, .15, 0x453355);
        part(side * .16, .8, -.14, .22, .3, .32, 0x76c786);
        part(side * .19, .93, -.1, .1, .12, .13, 0xb9fe8b, true);
        part(side * .16, .52, .43, .055, .19, .05, 0xeee6c0);
      }
      eyes(.62, .43, 0xff7459);
      return true;
    case 'spirit':
    case 'flame': {
      const fire = shape === 'flame';
      const tint = fire ? 0xff712e : 0x58b6cd;
      for (let n = 0; n < 6; n++) {
        const w = .13 + Math.sin(n * .5) * .3;
        part(Math.sin(n * 2) * .04, .2 + n * .16, 0, w, .17, w, fire ? 0xc64025 : 0x423865);
      }
      for (const side of [-1, 1]) {
        part(side * .28, .72, 0, .093, .41, .13, tint, true);
        part(side * .13, 1.06, 0, .1, side > 0 ? .38 : .22, .14, tint, true);
      }
      part(0, .67, .21, .13, .18, .05, tint, true);
      eyes(.96, .2, 0xffecae);
      return true;
    }
    case 'archer':
      part(.36, .64, .26, .045, .62, .05, 0xdba75f);
      for (const y of [.29, .99]) part(.36, y, .18, .05, .11, .19, 0xbc763a);
      part(.36, .64, .09, .017, .68, .017, 0xeed9b4);
      return false;
    case 'mage':
      part(.32, .62, .18, .066, 1.22, .06, 0x936347);
      part(.32, 1.26, .18, .14, .19, .14, 0xbc75ff, true);
      part(0, 1.24, 0, .55, .07, .55, 0x643f88);
      part(0, 1.34, 0, .22, .16, .22, 0x744b92);
      return false;
    case 'shield':
      part(-.18, .59, .26, .44, .65, .09, 0x748399);
      part(-.18, .59, .32, .13, .57, .045, 0xb8a16a);
      return false;
    case 'soldier':
    case 'guardian':
    case 'overlord':
    case 'queen':
    case undefined:
      return false;
  }
}
