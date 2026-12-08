import type { ContentPack } from '../content/schema.ts';
import type {
  ActiveStatus,
  Actor,
  Coord,
  DeathCause,
  FloorState,
  GameEvent,
  StatusSource,
  TileKind,
} from './types.ts';
import { inBounds, sameCoord } from './types.ts';

export function effectiveAttack(actor: Actor): number {
  return actor.attack + (actor.equippedWeapon?.attackBonus ?? 0);
}

export function effectiveDefense(actor: Actor, content: ContentPack): number {
  let bonus = actor.equippedArmor?.defenseBonus ?? 0;
  bonus += actor.equippedWeapon?.defenseBonus ?? 0;
  for (const st of actor.statuses) {
    const def = content.statuses.get(st.statusId);
    if (def) {
      bonus += def.defenseBonus;
    }
  }
  return actor.defense + bonus;
}

export function effectivePoisonResist(actor: Actor): number {
  return (
    (actor.equippedArmor?.poisonResist ?? 0) +
    (actor.equippedWeapon?.poisonResist ?? 0)
  );
}

export function effectiveFireResist(actor: Actor): number {
  return (
    (actor.equippedArmor?.fireResist ?? 0) +
    (actor.equippedWeapon?.fireResist ?? 0)
  );
}

export function applyEquipmentOnKill(actor: Actor): Actor {
  const healHp =
    (actor.equippedWeapon?.onKillHealHp ?? 0) +
    (actor.equippedArmor?.onKillHealHp ?? 0);
  const gainMana =
    (actor.equippedWeapon?.onKillGainMana ?? 0) +
    (actor.equippedArmor?.onKillGainMana ?? 0);
  if (healHp <= 0 && gainMana <= 0) return actor;
  return {
    ...actor,
    hp: Math.min(actor.maxHp, actor.hp + healHp),
    mana: Math.min(actor.maxMana, actor.mana + gainMana),
  };
}

export function isActorStunned(actor: Actor, content: ContentPack): boolean {
  return actor.statuses.some((st) => {
    const def = content.statuses.get(st.statusId);
    return Boolean(def?.preventsAction);
  });
}

export function applyStatusToActor(
  actor: Actor,
  statusId: string,
  duration: number,
  events: GameEvent[],
  source?: StatusSource,
): Actor {
  const existing = actor.statuses.find((s) => s.statusId === statusId);
  let nextStatuses: ActiveStatus[];
  if (existing) {
    nextStatuses = actor.statuses.map((s) =>
      s.statusId === statusId
        ? {
            statusId,
            remainingTurns: Math.max(s.remainingTurns, duration),
            source:
              duration >= s.remainingTurns && source
                ? source
                : (s.source ?? source),
          }
        : s,
    );
  } else {
    nextStatuses = [
      ...actor.statuses,
      { statusId, remainingTurns: duration, source },
    ];
  }
  events.push({
    type: 'status_applied',
    targetId: actor.id,
    targetName: actor.name,
    statusId,
    duration,
  });
  return { ...actor, statuses: nextStatuses };
}

export interface ActorTickOutcome {
  readonly actor: Actor;
  readonly lethalCause?: DeathCause | undefined;
}

export function tickActorStatusesDetailed(
  actor: Actor,
  content: ContentPack,
  events: GameEvent[],
): ActorTickOutcome {
  if (actor.statuses.length === 0) return { actor };

  let hp = actor.hp;
  let lethalCause: DeathCause | undefined;
  const remaining: ActiveStatus[] = [];

  for (const st of actor.statuses) {
    const def = content.statuses.get(st.statusId);
    if (def && def.damagePerTurn > 0 && hp > 0) {
      const resist =
        st.statusId === 'poisoned'
          ? effectivePoisonResist(actor)
          : st.statusId === 'burning'
            ? effectiveFireResist(actor)
            : 0;
      const dmg = Math.max(0, def.damagePerTurn - resist);
      const nextHp = Math.max(0, hp - dmg);
      events.push({
        type: 'status_ticked',
        targetId: actor.id,
        targetName: actor.name,
        statusId: st.statusId,
        damage: dmg,
      });
      if (nextHp <= 0 && !lethalCause) {
        lethalCause = {
          kind: 'status_effect',
          statusId: st.statusId,
          statusName: def.name,
          damage: dmg,
          source: st.source ?? { kind: 'unknown' },
        };
      }
      hp = nextHp;
    }
    const nextTurns = st.remainingTurns - 1;
    if (nextTurns > 0) {
      remaining.push({
        statusId: st.statusId,
        remainingTurns: nextTurns,
        source: st.source,
      });
    } else {
      events.push({
        type: 'status_expired',
        targetId: actor.id,
        statusId: st.statusId,
      });
    }
  }

  return { actor: { ...actor, hp, statuses: remaining }, lethalCause };
}

export function tickActorStatuses(
  actor: Actor,
  content: ContentPack,
  events: GameEvent[],
): Actor {
  return tickActorStatusesDetailed(actor, content, events).actor;
}

export function tickCooldownsAndResources(actor: Actor): Actor {
  const nextCooldowns: Record<string, number> = {};
  for (const [skillId, cd] of Object.entries(actor.cooldowns)) {
    if (cd > 1) {
      nextCooldowns[skillId] = cd - 1;
    }
  }
  return {
    ...actor,
    stamina: Math.min(actor.maxStamina, actor.stamina + 1),
    mana: Math.min(actor.maxMana, actor.mana + 1),
    cooldowns: nextCooldowns,
  };
}

export function applyTerrainEffectDetailed(
  actor: Actor,
  tile: TileKind,
  events: GameEvent[],
): ActorTickOutcome {
  if (actor.hp <= 0) return { actor };
  if (tile === 'fire_trap' || tile === 'poison_cloud' || tile === 'spike_trap') {
    const rawDamage = tile === 'fire_trap' ? 5 : tile === 'poison_cloud' ? 2 : 4;
    const resist =
      tile === 'fire_trap'
        ? effectiveFireResist(actor)
        : tile === 'poison_cloud'
          ? effectivePoisonResist(actor)
          : 0;
    const damage = Math.max(0, rawDamage - resist);
    const statusId =
      tile === 'fire_trap'
        ? 'burning'
        : tile === 'poison_cloud'
          ? 'poisoned'
          : 'stunned';
    const duration = tile === 'fire_trap' ? 2 : tile === 'poison_cloud' ? 3 : 1;
    const nextHp = Math.max(0, actor.hp - damage);
    events.push({
      type: 'terrain_triggered',
      actorId: actor.id,
      actorName: actor.name,
      terrain: tile,
      damage,
    });
    const updated = { ...actor, hp: nextHp };
    if (nextHp <= 0) {
      return {
        actor: updated,
        lethalCause: { kind: 'terrain', terrain: tile, damage },
      };
    }
    return {
      actor: applyStatusToActor(updated, statusId, duration, events, {
        kind: 'terrain',
        terrain: tile,
      }),
    };
  }
  return { actor };
}

export function applyTerrainEffect(
  actor: Actor,
  tile: TileKind,
  events: GameEvent[],
): Actor {
  return applyTerrainEffectDetailed(actor, tile, events).actor;
}

export function resolveKnockback(
  originPos: Coord,
  target: Actor,
  distance: number,
  floor: FloorState,
  blockedPositions: readonly Coord[],
  events: GameEvent[],
): Actor {
  if (target.hp <= 0 || distance <= 0) return target;
  const dx = Math.sign(target.pos.x - originPos.x);
  const dy = Math.sign(target.pos.y - originPos.y);
  if (dx === 0 && dy === 0) return target;

  let currentPos = target.pos;
  for (let step = 0; step < distance; step += 1) {
    const nextPos: Coord = { x: currentPos.x + dx, y: currentPos.y + dy };
    if (!inBounds(floor.map, nextPos)) break;
    const tile = floor.map.tiles[nextPos.y]?.[nextPos.x];
    if (!tile || tile === 'wall') break;
    if (blockedPositions.some((p) => sameCoord(p, nextPos))) break;
    currentPos = nextPos;
  }

  if (sameCoord(currentPos, target.pos)) {
    return target;
  }

  events.push({
    type: 'knocked_back',
    targetId: target.id,
    targetName: target.name,
    from: target.pos,
    to: currentPos,
  });

  const movedTarget: Actor = { ...target, pos: currentPos };
  const landedTile = floor.map.tiles[currentPos.y]?.[currentPos.x] ?? 'floor';
  return applyTerrainEffect(movedTarget, landedTile, events);
}
