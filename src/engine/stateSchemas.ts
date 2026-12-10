import { z } from 'zod';
import type { ActorStats, Coord } from './types.ts';

export const CoordSchema: z.ZodType<Coord> = z.object({
  x: z.number().int(),
  y: z.number().int(),
});

export const ActorStatsSchema: z.ZodType<ActorStats> = z.object({
  str: z.number().int().min(0),
  dex: z.number().int().min(0),
  int: z.number().int().min(0),
});

export const ForgeTierSchema = z.enum(['magic', 'rare', 'unique']);

export const HazardTileSchema = z.enum(['fire_trap', 'poison_cloud', 'spike_trap']);

export const StatusSourceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('actor'),
    actorId: z.string(),
    actorName: z.string(),
  }),
  z.object({
    kind: z.literal('terrain'),
    terrain: HazardTileSchema,
  }),
  z.object({
    kind: z.literal('encounter'),
    encounterId: z.string(),
    encounterName: z.string(),
    choiceId: z.string(),
    choiceLabel: z.string(),
  }),
  z.object({
    kind: z.literal('skill'),
    skillId: z.string(),
    skillName: z.string(),
  }),
  z.object({ kind: z.literal('unknown') }),
]);

export const DeathCauseSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('direct_attack'),
    attackerId: z.string(),
    attackerName: z.string(),
    isRanged: z.boolean(),
    damage: z.number().int(),
  }),
  z.object({
    kind: z.literal('status_effect'),
    statusId: z.string(),
    statusName: z.string(),
    damage: z.number().int(),
    source: StatusSourceSchema,
  }),
  z.object({
    kind: z.literal('terrain'),
    terrain: HazardTileSchema,
    damage: z.number().int(),
  }),
  z.object({
    kind: z.literal('encounter'),
    encounterId: z.string(),
    encounterName: z.string(),
    choiceId: z.string(),
    choiceLabel: z.string(),
    damage: z.number().int(),
  }),
  z.object({
    kind: z.literal('recoil'),
    sourceLabel: z.string(),
    damage: z.number().int(),
  }),
  z.object({ kind: z.literal('unknown') }),
]);

export const ObservedBossSchema = z.object({
  id: z.string(),
  name: z.string(),
  hp: z.number().int().min(0),
  maxHp: z.number().int().min(1),
});

