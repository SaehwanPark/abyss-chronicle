import type { RngState } from './rng.ts';
import { pick } from './rng.ts';
import type { ActorKind, ItemInstance } from './types.ts';

export interface ItemDefinition {
  readonly defId: string;
  readonly name: string;
  readonly kind: ItemInstance['kind'];
  readonly healAmount?: number | undefined;
  readonly attackBonus?: number | undefined;
  readonly defenseBonus?: number | undefined;
  readonly minDepth: number;
  readonly description: string;
}

export const ITEM_CATALOG: readonly ItemDefinition[] = [
  {
    defId: 'healing_potion',
    name: '치유 물약',
    kind: 'consumable',
    healAmount: 10,
    minDepth: 1,
    description: 'HP를 10 회복합니다.',
  },
  {
    defId: 'greater_healing_potion',
    name: '상급 치유 물약',
    kind: 'consumable',
    healAmount: 20,
    minDepth: 2,
    description: 'HP를 20 회복합니다.',
  },
  {
    defId: 'rusty_dagger',
    name: '녹슨 단검',
    kind: 'weapon',
    attackBonus: 2,
    minDepth: 1,
    description: '공격력 +2.',
  },
  {
    defId: 'iron_sword',
    name: '강철 검',
    kind: 'weapon',
    attackBonus: 4,
    minDepth: 2,
    description: '공격력 +4.',
  },
  {
    defId: 'battle_axe',
    name: '전투 도끼',
    kind: 'weapon',
    attackBonus: 6,
    minDepth: 3,
    description: '공격력 +6.',
  },
  {
    defId: 'leather_armor',
    name: '가죽 갑옷',
    kind: 'armor',
    defenseBonus: 1,
    minDepth: 1,
    description: '방어력 +1.',
  },
  {
    defId: 'chain_mail',
    name: '사슬 갑옷',
    kind: 'armor',
    defenseBonus: 3,
    minDepth: 2,
    description: '방어력 +3.',
  },
];

export interface EnemyTemplate {
  readonly kind: Exclude<ActorKind, 'player'>;
  readonly name: string;
  readonly maxHp: number;
  readonly attack: number;
  readonly defense: number;
  readonly fovRadius: number;
  readonly xpValue: number;
}

export const ENEMY_TEMPLATES: Record<
  Exclude<ActorKind, 'player'>,
  EnemyTemplate
> = {
  goblin: {
    kind: 'goblin',
    name: '고블린',
    maxHp: 10,
    attack: 3,
    defense: 0,
    fovRadius: 6,
    xpValue: 10,
  },
  orc: {
    kind: 'orc',
    name: '오크 전사',
    maxHp: 16,
    attack: 5,
    defense: 1,
    fovRadius: 6,
    xpValue: 20,
  },
  skeleton: {
    kind: 'skeleton',
    name: '해골 병사',
    maxHp: 20,
    attack: 6,
    defense: 2,
    fovRadius: 7,
    xpValue: 30,
  },
};

/** 층 깊이에 맞는 아이템 인스턴스를 무작위 생성합니다. */
export function rollItemForDepth(
  rng: RngState,
  depth: number,
  instanceId: string,
): { item: ItemInstance; nextRng: RngState } {
  const pool = ITEM_CATALOG.filter((def) => def.minDepth <= depth);
  const { value: def, next } = pick(rng, pool);
  return {
    item: {
      id: instanceId,
      defId: def.defId,
      name: def.name,
      kind: def.kind,
      healAmount: def.healAmount,
      attackBonus: def.attackBonus,
      defenseBonus: def.defenseBonus,
      description: def.description,
    },
    nextRng: next,
  };
}

/** 층 깊이에 맞는 적 종류를 선택합니다. */
export function rollEnemyKindForDepth(
  rng: RngState,
  depth: number,
): { kind: Exclude<ActorKind, 'player'>; nextRng: RngState } {
  const pool: Exclude<ActorKind, 'player'>[] =
    depth <= 1
      ? ['goblin']
      : depth === 2
        ? ['goblin', 'orc']
        : ['orc', 'skeleton'];
  const { value, next } = pick(rng, pool);
  return { kind: value, nextRng: next };
}
