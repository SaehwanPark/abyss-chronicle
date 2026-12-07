import type { ContentPack } from '../content/schema.ts';
import type {
  ActiveStatus,
  Actor,
  Coord,
  FloorState,
  GameEvent,
  TileKind,
} from './types.ts';
import { inBounds, sameCoord } from './types.ts';

export function effectiveAttack(actor: Actor): number {
  return actor.attack + (actor.equippedWeapon?.attackBonus ?? 0);
}

export function effectiveDefense(actor: Actor, content: ContentPack): number {
  let bonus = actor.equippedArmor?.defenseBonus ?? 0;
  for (const st of actor.statuses) {
    const def = content.statuses.get(st.statusId);
    if (def) {
      bonus += def.defenseBonus;
    }
  }
  return actor.defense + bonus;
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
): Actor {
  const existing = actor.statuses.find((s) => s.statusId === statusId);
  let nextStatuses: ActiveStatus[];
  if (existing) {
    nextStatuses = actor.statuses.map((s) =>
      s.statusId === statusId
        ? { statusId, remainingTurns: Math.max(s.remainingTurns, duration) }
        : s,
    );
  } else {
    nextStatuses = [...actor.statuses, { statusId, remainingTurns: duration }];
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

export function tickActorStatuses(
  actor: Actor,
  content: ContentPack,
  events: GameEvent[],
): Actor {
  if (actor.statuses.length === 0) return actor;

  let hp = actor.hp;
  const remaining: ActiveStatus[] = [];

  for (const st of actor.statuses) {
    const def = content.statuses.get(st.statusId);
    if (def && def.damagePerTurn > 0 && hp > 0) {
      hp = Math.max(0, hp - def.damagePerTurn);
      events.push({
        type: 'status_ticked',
        targetId: actor.id,
        targetName: actor.name,
        statusId: st.statusId,
        damage: def.damagePerTurn,
      });
    }
    const nextTurns = st.remainingTurns - 1;
    if (nextTurns > 0) {
      remaining.push({ statusId: st.statusId, remainingTurns: nextTurns });
    } else {
      events.push({
        type: 'status_expired',
        targetId: actor.id,
        statusId: st.statusId,
      });
    }
  }

  return { ...actor, hp, statuses: remaining };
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

export function applyTerrainEffect(
  actor: Actor,
  tile: TileKind,
  events: GameEvent[],
): Actor {
  if (actor.hp <= 0) return actor;
  if (tile === 'fire_trap') {
    const damage = 5;
    const nextHp = Math.max(0, actor.hp - damage);
    events.push({
      type: 'terrain_triggered',
      actorId: actor.id,
      actorName: actor.name,
      terrain: 'fire_trap',
      damage,
    });
    const updated = { ...actor, hp: nextHp };
    return nextHp > 0 ? applyStatusToActor(updated, 'burning', 2, events) : updated;
  }
  if (tile === 'poison_cloud') {
    const damage = 2;
    const nextHp = Math.max(0, actor.hp - damage);
    events.push({
      type: 'terrain_triggered',
      actorId: actor.id,
      actorName: actor.name,
      terrain: 'poison_cloud',
      damage,
    });
    const updated = { ...actor, hp: nextHp };
    return nextHp > 0 ? applyStatusToActor(updated, 'poisoned', 3, events) : updated;
  }
  if (tile === 'spike_trap') {
    const damage = 4;
    const nextHp = Math.max(0, actor.hp - damage);
    events.push({
      type: 'terrain_triggered',
      actorId: actor.id,
      actorName: actor.name,
      terrain: 'spike_trap',
      damage,
    });
    const updated = { ...actor, hp: nextHp };
    return nextHp > 0 ? applyStatusToActor(updated, 'stunned', 1, events) : updated;
  }
  return actor;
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
