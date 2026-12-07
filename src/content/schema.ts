import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

export const StatusDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  preventsAction: z.boolean(),
  damagePerTurn: z.number().int().min(0),
  defenseBonus: z.number().int(),
});

export const SkillEffectSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('damage'),
    damageType: z.enum(['physical', 'fire', 'poison']),
    powerMultiplier: z.number().positive().optional(),
    flatDamage: z.number().int().min(0).optional(),
  }),
  z.object({
    type: z.literal('knockback'),
    distance: z.number().int().min(1).max(5),
  }),
  z.object({
    type: z.literal('apply_status'),
    statusId: z.string().min(1),
    duration: z.number().int().min(1),
    probability: z.number().min(0).max(1),
  }),
  z.object({
    type: z.literal('heal'),
    amount: z.number().int().min(1),
  }),
]);

export const SkillDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  target: z.enum(['self', 'adjacent_enemy', 'ranged_enemy']),
  range: z.number().int().min(0),
  requiresLos: z.boolean(),
  cost: z.object({
    stamina: z.number().int().min(0),
    mana: z.number().int().min(0),
  }),
  cooldown: z.number().int().min(0),
  effects: z.array(SkillEffectSchema).min(1),
});

export const EnemyDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  maxHp: z.number().int().min(1),
  attack: z.number().int().min(0),
  defense: z.number().int().min(0),
  fovRadius: z.number().int().min(1),
  xpValue: z.number().int().min(0),
  minDepth: z.number().int().min(1),
  rangedRange: z.number().int().min(0),
  rangedDamage: z.number().int().min(0),
  inflictStatusId: z.string().min(1).optional(),
  inflictDuration: z.number().int().min(1).optional(),
});

export const ItemDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(['consumable', 'weapon', 'armor']),
  healAmount: z.number().int().min(1).optional(),
  manaAmount: z.number().int().min(1).optional(),
  cleansesStatuses: z.boolean().optional(),
  attackBonus: z.number().int().min(1).optional(),
  defenseBonus: z.number().int().min(1).optional(),
  minDepth: z.number().int().min(1),
  description: z.string().min(1),
});

export type StatusDefinition = z.infer<typeof StatusDefinitionSchema>;
export type SkillEffect = z.infer<typeof SkillEffectSchema>;
export type SkillDefinition = z.infer<typeof SkillDefinitionSchema>;
export type EnemyDefinition = z.infer<typeof EnemyDefinitionSchema>;
export type ContentItemDefinition = z.infer<typeof ItemDefinitionSchema>;

export interface ContentPack {
  readonly version: string;
  readonly statuses: ReadonlyMap<string, StatusDefinition>;
  readonly skills: ReadonlyMap<string, SkillDefinition>;
  readonly enemies: ReadonlyMap<string, EnemyDefinition>;
  readonly items: ReadonlyMap<string, ContentItemDefinition>;
}

export interface RawContentFiles {
  readonly statusesYaml: string;
  readonly skillsYaml: string;
  readonly enemiesYaml: string;
  readonly itemsYaml: string;
}

export class ContentValidationError extends Error {
  public readonly sourceFile: string;
  public readonly fieldPath: string;

  constructor(sourceFile: string, fieldPath: string, message: string) {
    super(`[${sourceFile} :: ${fieldPath}] ${message}`);
    this.name = 'ContentValidationError';
    this.sourceFile = sourceFile;
    this.fieldPath = fieldPath;
  }
}

function parseYamlFile<T>(
  sourceFile: string,
  rawYaml: string,
  schema: z.ZodType<T>,
): T {
  let parsed: unknown;
  try {
    parsed = parseYaml(rawYaml);
  } catch (err) {
    throw new ContentValidationError(
      sourceFile,
      '<root>',
      `YAML 파싱 오류: ${String(err)}`,
    );
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue?.path.join('.') || '<root>';
    throw new ContentValidationError(
      sourceFile,
      path,
      issue?.message ?? '스키마 검증 실패',
    );
  }
  return result.data;
}

function indexById<T extends { id: string }>(
  sourceFile: string,
  listName: string,
  items: readonly T[],
): Map<string, T> {
  const map = new Map<string, T>();
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    if (map.has(item.id)) {
      throw new ContentValidationError(
        sourceFile,
        `${listName}[${i}].id`,
        `중복된 ID입니다: "${item.id}"`,
      );
    }
    map.set(item.id, item);
  }
  return map;
}

/**
 * 원시 YAML 문자열 묶음을 파싱, 스키마 검증 및 참조 무결성 검증하여 ContentPack을 생성합니다.
 */
export function buildContentPack(raw: RawContentFiles): ContentPack {
  const statusesDoc = parseYamlFile(
    'statuses.yaml',
    raw.statusesYaml,
    z.object({
      version: z.number().int().min(1),
      statuses: z.array(StatusDefinitionSchema).min(1),
    }),
  );
  const skillsDoc = parseYamlFile(
    'skills.yaml',
    raw.skillsYaml,
    z.object({
      version: z.number().int().min(1),
      skills: z.array(SkillDefinitionSchema).min(1),
    }),
  );
  const enemiesDoc = parseYamlFile(
    'enemies.yaml',
    raw.enemiesYaml,
    z.object({
      version: z.number().int().min(1),
      enemies: z.array(EnemyDefinitionSchema).min(1),
    }),
  );
  const itemsDoc = parseYamlFile(
    'items.yaml',
    raw.itemsYaml,
    z.object({
      version: z.number().int().min(1),
      items: z.array(ItemDefinitionSchema).min(1),
    }),
  );

  const statuses = indexById('statuses.yaml', 'statuses', statusesDoc.statuses);
  const skills = indexById('skills.yaml', 'skills', skillsDoc.skills);
  const enemies = indexById('enemies.yaml', 'enemies', enemiesDoc.enemies);
  const items = indexById('items.yaml', 'items', itemsDoc.items);

  // 참조 무결성 및 타겟-효과 호환성 검증
  for (let i = 0; i < skillsDoc.skills.length; i += 1) {
    const skill = skillsDoc.skills[i]!;
    if (skill.target === 'self' && skill.range !== 0) {
      throw new ContentValidationError(
        'skills.yaml',
        `skills[${i}].range`,
        `자가(self) 대상 스킬 "${skill.id}"의 range는 0이어야 합니다.`,
      );
    }

    for (let j = 0; j < skill.effects.length; j += 1) {
      const effect = skill.effects[j]!;
      if (effect.type === 'apply_status' && !statuses.has(effect.statusId)) {
        throw new ContentValidationError(
          'skills.yaml',
          `skills[${i}].effects[${j}].statusId`,
          `존재하지 않는 상태 이상 참조입니다: "${effect.statusId}"`,
        );
      }
      if (effect.type === 'knockback' && skill.target === 'self') {
        throw new ContentValidationError(
          'skills.yaml',
          `skills[${i}].effects[${j}]`,
          `자가(self) 대상 스킬 "${skill.id}"에는 knockback 효과를 사용할 수 없습니다.`,
        );
      }
    }
  }

  for (let i = 0; i < enemiesDoc.enemies.length; i += 1) {
    const enemy = enemiesDoc.enemies[i]!;
    if (enemy.inflictStatusId && !statuses.has(enemy.inflictStatusId)) {
      throw new ContentValidationError(
        'enemies.yaml',
        `enemies[${i}].inflictStatusId`,
        `존재하지 않는 상태 이상 참조입니다: "${enemy.inflictStatusId}"`,
      );
    }
  }

  return {
    version: `${statusesDoc.version}.${skillsDoc.version}.${enemiesDoc.version}.${itemsDoc.version}`,
    statuses,
    skills,
    enemies,
    items,
  };
}
