import { z } from 'zod';
import { SAVE_SCHEMA_VERSION } from './step.ts';
import type { GameState } from './types.ts';

const CoordSchema = z.object({
  x: z.number().int(),
  y: z.number().int(),
});

const ItemInstanceSchema = z.object({
  id: z.string(),
  defId: z.string(),
  name: z.string(),
  kind: z.enum(['consumable', 'weapon', 'armor']),
  healAmount: z.number().optional(),
  attackBonus: z.number().optional(),
  defenseBonus: z.number().optional(),
  description: z.string(),
});

const ActorSchema = z.object({
  id: z.string(),
  kind: z.enum(['player', 'goblin', 'orc', 'skeleton']),
  name: z.string(),
  pos: CoordSchema,
  hp: z.number().int().min(0),
  maxHp: z.number().int().min(1),
  attack: z.number().int(),
  defense: z.number().int(),
  fovRadius: z.number().int().min(1),
  level: z.number().int().min(1),
  xp: z.number().int().min(0),
  nextLevelXp: z.number().int().min(0),
  xpValue: z.number().int().optional(),
  lastSeenPlayerPos: CoordSchema.optional(),
  inventory: z.array(ItemInstanceSchema),
  equippedWeapon: ItemInstanceSchema.nullable(),
  equippedArmor: ItemInstanceSchema.nullable(),
});

const TileKindSchema = z.enum([
  'wall',
  'floor',
  'stairs_down',
  'stairs_up',
  'stairs_exit',
]);

const FloorStateSchema = z.object({
  depth: z.number().int().min(1),
  map: z.object({
    width: z.number().int().min(1),
    height: z.number().int().min(1),
    tiles: z.array(z.array(TileKindSchema)),
    startPos: CoordSchema,
    stairsUpPos: CoordSchema.optional(),
    stairsDownPos: CoordSchema.optional(),
    exitPos: CoordSchema.optional(),
  }),
  enemies: z.array(ActorSchema),
  groundItems: z.array(
    z.object({
      item: ItemInstanceSchema,
      pos: CoordSchema,
    }),
  ),
  explored: z.array(z.array(z.boolean())),
});

const SaveStateSchema = z.object({
  version: z.string(),
  schemaVersion: z.number().int(),
  seed: z.string().min(1),
  rng: z.object({
    seed: z.string(),
    state: z.number().int(),
  }),
  turn: z.number().int().min(0),
  status: z.enum(['playing', 'victory', 'defeat']),
  totalFloors: z.number().int().min(1),
  currentFloor: z.number().int().min(1),
  floors: z.array(FloorStateSchema).min(1),
  player: ActorSchema,
  visible: z.array(z.array(z.boolean())),
  eventLog: z.array(z.record(z.unknown())),
});

export type LoadSaveResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly message: string };

/** 게임 상태를 JSON 문자열로 직렬화합니다. */
export function serializeSave(state: GameState): string {
  return JSON.stringify(state);
}

/**
 * 저장 JSON 문자열을 검증하고 복원합니다.
 * 스키마 버전 불일치나 손상된 데이터는 명시적 오류를 반환합니다.
 */
export function deserializeSave(raw: string): LoadSaveResult {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return { ok: false, message: '저장 데이터가 올바른 JSON 형식이 아닙니다.' };
  }

  const parsed = SaveStateSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return {
      ok: false,
      message: `저장 데이터 구조 검증 실패: ${parsed.error.issues[0]?.message ?? '알 수 없는 오류'}`,
    };
  }

  if (parsed.data.schemaVersion !== SAVE_SCHEMA_VERSION) {
    return {
      ok: false,
      message: `호환되지 않는 저장 버전입니다 (저장: v${parsed.data.schemaVersion}, 현재: v${SAVE_SCHEMA_VERSION}).`,
    };
  }

  if (parsed.data.currentFloor > parsed.data.floors.length) {
    return {
      ok: false,
      message: '저장된 현재 층 번호가 유효 범위를 벗어났습니다.',
    };
  }

  return {
    ok: true,
    state: parsed.data as unknown as GameState,
  };
}
