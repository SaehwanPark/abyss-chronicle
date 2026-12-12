import { getCurrentFloorState, type Actor, type GameState } from '../../src/engine/index.ts';

export function makeEnemy(id: string, x: number, y: number, hp = 15): Actor {
  return {
    id,
    kind: 'goblin',
    name: `고블린-${id}`,
    pos: { x, y },
    hp,
    maxHp: hp,
    stamina: 8,
    maxStamina: 8,
    mana: 0,
    maxMana: 0,
    attack: 3,
    defense: 0,
    fovRadius: 6,
    level: 1,
    xp: 0,
    nextLevelXp: 30,
    xpValue: 10,
    skills: [],
    cooldowns: {},
    statuses: [],
    inventory: [],
    equippedWeapon: null,
    equippedArmor: null,
  };
}

export function makeOpenArena(
  base: GameState,
  playerPos: { x: number; y: number },
  enemies: Actor[],
  wallPos?: { x: number; y: number },
): GameState {
  const floor = getCurrentFloorState(base);
  const tiles = Array.from({ length: 9 }, (_, y) =>
    Array.from({ length: 11 }, (_, x) => {
      if (x === 0 || y === 0 || x === 10 || y === 8) return 'wall' as const;
      if (wallPos && x === wallPos.x && y === wallPos.y) return 'wall' as const;
      return 'floor' as const;
    }),
  );
  return {
    ...base,
    player: { ...base.player, pos: playerPos },
    floors: [
      {
        ...floor,
        map: { width: 11, height: 9, tiles, startPos: playerPos },
        enemies,
        groundItems: [],
        encounters: [],
        explored: Array.from({ length: 9 }, () => Array.from({ length: 11 }, () => true)),
      },
    ],
    visible: Array.from({ length: 9 }, () => Array.from({ length: 11 }, () => true)),
  };
}
