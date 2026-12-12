import type { ContentPack } from '../content/schema.ts';
import { createNewRun } from '../engine/step.ts';
import { computeFov } from '../engine/fov.ts';
import type { Actor, EliteTrait, GameState, TileKind } from '../engine/types.ts';

/** 시각 회귀용 격리 공간. 생성된 액터를 재배치하고 예고·페이즈는 실제 적 시계에 맡긴다. */
export function signalScene(name: string | null, content: ContentPack): GameState | undefined {
  if (!name || !['elite', 'cast', 'range', 'guardian', 'queen', 'overlord'].includes(name)) return undefined;
  const range = name === 'range';
  const hero = name === 'elite' ? 'warrior' : 'pyromancer';
  const game = createNewRun('signal-1', content, undefined, 'deep_campaign', hero);
  const depth = name === 'overlord' ? 12 : name === 'elite' || name === 'guardian' ? 4 : 8;
  const floor = game.floors[depth - 1];
  if (!floor) throw new Error('실험용 구역을 생성할 수 없습니다.');
  const pool = game.floors.flatMap(f => f.enemies);
  const boss = floor.enemies.find(e => e.isBoss);
  const normal = floor.enemies.filter(e => !e.isBoss && !e.eliteTrait);
  const traits: EliteTrait[] = ['berserk', 'regenerating', 'venomous', 'warded'];
  const enemies: Actor[] = [];
  if (!range && name !== 'elite' && name !== 'cast' && boss) {
    enemies.push({ ...boss, pos: { x: 6, y: 4 }, hp: Math.floor(boss.maxHp / 2) });
  }
  if (name === 'elite') {
    traits.forEach((trait, i) => {
      const actor = pool.find(e => e.eliteTrait === trait);
      if (actor) enemies.push({ ...actor, pos: { x: 4 + i + Number(i >= 2), y: i === 1 || i === 2 ? 5 : 4 } });
    });
  }
  if (range) {
    normal.slice(0, 3).forEach((actor, i) => {
      enemies.push({ ...actor, pos: { x: i === 1 ? 5 : 6, y: i === 2 ? 5 : 7 } });
    });
  } else normal.slice(0, 2).forEach((actor, i) => {
    enemies.push({ ...actor, pos: { x: name === 'elite' ? 5 + i * 2 : 4 + i * 4, y: 3 } });
  });
  const pos = { x: 6, y: 8 };
  const tiles: TileKind[][] = Array.from({ length: 12 }, (_, y) =>
    Array.from({ length: 13 }, (_, x) => y === 0 || y === 11 || x === 0 || x === 12 ||
      ((x === 3 || x === 9) && y === 4) || ((x === 4 || x === 8) && y === 2) ? 'wall' : 'floor'));
  const map = { width: 13, height: 12, tiles, startPos: pos };
  const visible = computeFov(map, pos, game.player.fovRadius);
  const equippedWeapon = range && game.player.equippedWeapon
    ? { ...game.player.equippedWeapon, aoeRadiusBonus: 1 } : game.player.equippedWeapon;
  const skills = range ? ['cleave_strike', 'piercing_shot', 'multi_shot', 'whirlwind', 'inferno_blast']
    : name === 'elite' ? game.player.skills : ['inferno_blast', 'flame_nova', 'firebolt'];
  return {
    ...game, currentFloor: depth, visible, player: { ...game.player, equippedWeapon, pos, skills, learnedSkills: skills },
    floors: game.floors.map(f => f.depth !== depth ? f : {
      depth, biome: f.biome, enemies, map, explored: visible, encounters: [], groundItems: [],
    }),
  };
}
