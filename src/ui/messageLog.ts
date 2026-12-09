import type { PlayerObservation } from '../application/session.ts';
import {
  chebyshevDistance,
  sameCoord,
  type Coord,
  type GameEvent,
} from '../engine/index.ts';

export type LogTone = 'normal' | 'danger' | 'reward' | 'system';

export interface LogMessage {
  readonly id: number;
  readonly turn: number;
  readonly tone: LogTone;
  readonly text: string;
}

export const MAX_LOG_MESSAGES = 300;

/**
 * 플레이어와 다른 좌표 사이의 8방위 한국어 방향을 반환한다.
 */
export function formatDirectionKo(from: Coord, to: Coord): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return '발밑';
  const ns = dy < 0 ? '북' : dy > 0 ? '남' : '';
  const ew = dx > 0 ? '동' : dx < 0 ? '서' : '';
  return `${ns}${ew}`;
}

/**
 * 원본 엔진 이벤트를 플레이어용 메시지로 변환한다.
 * 일상 이동(moved)과 시야 밖 액터에 대한 비공개 사건은 제외한다.
 */
export function formatPlayerEvent(
  event: GameEvent,
  visibleActorIds: ReadonlySet<string>,
): { readonly tone: LogTone; readonly text: string } | null {
  switch (event.type) {
    case 'moved':
      return null;
    case 'run_started':
      return {
        tone: 'system',
        text: `던전 탐색을 시작했습니다 (시드: ${event.seed}).`,
      };
    case 'waited':
      return { tone: 'normal', text: '한 턴 대기하며 주변을 살핍니다.' };
    case 'rested':
      return {
        tone: 'reward',
        text: `휴식하여 체력을 ${event.healed} 회복했습니다.`,
      };
    case 'attacked': {
      const involvesPlayer =
        event.attackerId === 'player' || event.targetId === 'player';
      if (
        !involvesPlayer &&
        !visibleActorIds.has(event.attackerId) &&
        !visibleActorIds.has(event.targetId)
      ) {
        return null;
      }
      return {
        tone: event.targetId === 'player' ? 'danger' : 'normal',
        text: `${event.attackerName}이(가) ${event.targetName}에게 ${event.isRanged ? '원거리 ' : ''}${event.damage} 피해 (남은 HP ${event.targetHpAfter}).`,
      };
    }
    case 'skill_used':
      if (
        event.actorId !== 'player' &&
        !visibleActorIds.has(event.actorId)
      ) {
        return null;
      }
      return { tone: 'normal', text: `${event.skillName} 스킬을 사용했습니다!` };
    case 'skill_learned':
      return {
        tone: 'reward',
        text: `레벨 ${event.level} 스킬 [${event.skillName}]을(를) 학습했습니다!`,
      };
    case 'skill_equipped':
      return {
        tone: 'system',
        text: `[${event.skillName}]을(를) 슬롯 ${event.slotIndex + 1}에 장착했습니다.`,
      };
    case 'knocked_back':
      if (
        event.targetId !== 'player' &&
        !visibleActorIds.has(event.targetId)
      ) {
        return null;
      }
      return {
        tone: 'normal',
        text: `${event.targetName}이(가) 밀려났습니다!`,
      };
    case 'status_applied':
      if (
        event.targetId !== 'player' &&
        !visibleActorIds.has(event.targetId)
      ) {
        return null;
      }
      return {
        tone: event.targetId === 'player' ? 'danger' : 'normal',
        text: `${event.targetName}에게 [${event.statusId}] 적용 (${event.duration}턴).`,
      };
    case 'status_ticked':
      if (
        event.targetId !== 'player' &&
        !visibleActorIds.has(event.targetId)
      ) {
        return null;
      }
      return {
        tone: event.targetId === 'player' ? 'danger' : 'normal',
        text: `${event.targetName}이(가) [${event.statusId}]로 ${event.damage} 피해.`,
      };
    case 'status_expired':
      if (
        event.targetId !== 'player' &&
        !visibleActorIds.has(event.targetId)
      ) {
        return null;
      }
      return {
        tone: 'normal',
        text: `[${event.statusId}] 상태가 해제되었습니다.`,
      };
    case 'actor_stunned':
      if (
        event.actorId !== 'player' &&
        !visibleActorIds.has(event.actorId)
      ) {
        return null;
      }
      return {
        tone: event.actorId === 'player' ? 'danger' : 'normal',
        text: `${event.actorName}은(는) 기절해 행동할 수 없습니다!`,
      };
    case 'terrain_triggered':
      if (
        event.actorId !== 'player' &&
        !visibleActorIds.has(event.actorId)
      ) {
        return null;
      }
      return {
        tone: 'danger',
        text: `${event.actorName}이(가) 위험 지형(${event.terrain})에서 ${event.damage} 피해!`,
      };
    case 'actor_died':
      if (
        event.actorId !== 'player' &&
        !visibleActorIds.has(event.actorId)
      ) {
        return null;
      }
      return {
        tone: event.actorId === 'player' ? 'danger' : 'reward',
        text: `${event.actorName}이(가) 쓰러졌습니다!`,
      };
    case 'xp_gained':
      return {
        tone: 'reward',
        text: `경험치 +${event.amount} 획득 (누적 ${event.totalXp}).`,
      };
    case 'leveled_up': {
      const statParts: string[] = [];
      if (event.statGains?.str) statParts.push(`힘 +${event.statGains.str}`);
      if (event.statGains?.dex) statParts.push(`민첩 +${event.statGains.dex}`);
      if (event.statGains?.int) statParts.push(`지능 +${event.statGains.int}`);
      if (event.attackBonus > 0) statParts.push(`공격 +${event.attackBonus}`);
      const detail = [
        `최대 HP +${event.maxHpBonus}`,
        ...statParts,
        '자원 완전 회복',
      ].join(', ');
      return {
        tone: 'reward',
        text: `레벨 업! Lv.${event.newLevel} (${detail}).`,
      };
    }
    case 'floor_changed':
      return {
        tone: 'system',
        text: `지하 ${event.fromFloor}층 → 지하 ${event.toFloor}층으로 이동했습니다.`,
      };
    case 'item_picked_up':
      return { tone: 'reward', text: `${event.itemName}을(를) 주웠습니다.` };
    case 'item_used':
      return {
        tone: 'reward',
        text: `${event.itemName} 사용 (HP +${event.healed}).`,
      };
    case 'item_equipped':
      return { tone: 'normal', text: `${event.itemName}을(를) 장착했습니다.` };
    case 'item_dropped':
      return {
        tone: 'normal',
        text: `${event.itemName}을(를) 바닥에 내려놓았습니다.`,
      };
    case 'relic_collected':
      return {
        tone: 'reward',
        text: `목표 유물 [${event.relicName}] 회수! 탈출 계단으로 향하세요.`,
      };
    case 'encounter_resolved':
      return {
        tone: 'system',
        text: `[${event.encounterName}] ${event.choiceLabel}`,
      };
    case 'victory_escaped':
      return {
        tone: 'reward',
        text: `승리! ${event.turn}턴 만에 던전을 돌파하고 생환했습니다.`,
      };
    case 'defeat_slain':
      return {
        tone: 'danger',
        text: `패배... ${event.turn}턴 만에 쓰러졌습니다.`,
      };
    case 'run_abandoned':
      return {
        tone: 'system',
        text: `탐험을 포기했습니다 (턴 ${event.turn}).`,
      };
    case 'telegraph_started':
      if (!visibleActorIds.has(event.actorId)) return null;
      return {
        tone: 'danger',
        text: `경고! ${event.actorName}이(가) (${event.targetPos.x}, ${event.targetPos.y})에 [${event.label}]을(를) 예고했습니다!`,
      };
    case 'telegraph_executed':
      if (!visibleActorIds.has(event.actorId)) return null;
      return {
        tone: event.damage > 0 ? 'danger' : 'normal',
        text:
          event.damage > 0
            ? `${event.actorName}의 예고 공격이 명중해 ${event.damage} 피해!`
            : `${event.actorName}의 예고 공격을 회피했습니다.`,
      };
    case 'boss_phase_changed':
      if (!visibleActorIds.has(event.bossId)) return null;
      return {
        tone: 'danger',
        text: `${event.bossName}이(가) 2페이즈에 돌입했습니다!`,
      };
    case 'boss_reward_offered':
      return {
        tone: 'reward',
        text: `보스 [${event.bossName}] 처치 보상 선택지가 열렸습니다!`,
      };
    case 'boss_reward_claimed':
      return {
        tone: 'reward',
        text: `고유 보상 [${event.itemName}]을(를) 획득했습니다!`,
      };
    case 'boss_reward_converted':
      return {
        tone: 'reward',
        text: `보상 대신 재련 조각 ${event.amount}개를 받았습니다 (보유: ${event.totalShards}개).`,
      };
    case 'item_salvaged':
      return {
        tone: 'reward',
        text: `[${event.itemName}]을(를) 분해해 재련 조각 ${event.amount}개를 얻었습니다 (보유: ${event.totalShards}개).`,
      };
    case 'forge_item_crafted':
      return {
        tone: 'reward',
        text: `[${event.itemName}]을(를) ${event.cost}조각에 제작했습니다 (남은 제작 ${event.remainingUses}회).`,
      };
    case 'gold_gained':
      return {
        tone: 'reward',
        text: `${event.amount}G를 획득했습니다 (보유: ${event.totalGold}G).`,
      };
    case 'item_bought':
      return {
        tone: 'system',
        text: `[${event.itemName}]을(를) ${event.price}G에 구매했습니다.`,
      };
    case 'item_sold':
      return {
        tone: 'reward',
        text: `[${event.itemName}]을(를) ${event.price}G에 판매했습니다.`,
      };
  }
}

/**
 * before/after 현재 시야(FOV) 차이를 비교해 새 발견·재등장 위협 메시지를 생성한다.
 * explored 기반 캐시가 아니라 obs.visible[y][x]만 사용하여 숨은 정보를 누출하지 않는다.
 */
/**
 * 턴 내 이벤트를 플레이어 로그 항목으로 변환하며, 다중 피격/처치 스킬은 집계 요약을 제공합니다.
 */
export function formatTurnEventsForLog(
  events: readonly GameEvent[],
  visibleActorIds: ReadonlySet<string>,
): Array<{ readonly tone: LogTone; readonly text: string }> {
  const playerSkill = events.find(
    (e): e is Extract<GameEvent, { type: 'skill_used' }> =>
      e.type === 'skill_used' && e.actorId === 'player',
  );
  const playerAttacks = events.filter(
    (e): e is Extract<GameEvent, { type: 'attacked' }> =>
      e.type === 'attacked' && e.attackerId === 'player',
  );
  if (playerSkill && playerAttacks.length >= 2) {
    const kills = events.filter(
      (e): e is Extract<GameEvent, { type: 'actor_died' }> =>
        e.type === 'actor_died' && e.byActorId === 'player',
    ).length;
    const entries: Array<{ readonly tone: LogTone; readonly text: string }> = [
      {
        tone: kills > 0 ? 'reward' : 'normal',
        text: `${playerSkill.skillName}: ${playerAttacks.length}명 적중${kills > 0 ? `, ${kills}명 처치` : ''}!`,
      },
    ];
    for (const ev of events) {
      if (
        ev.type === 'skill_used' ||
        (ev.type === 'attacked' && ev.attackerId === 'player') ||
        (ev.type === 'actor_died' && ev.byActorId === 'player')
      ) {
        continue;
      }
      const formatted = formatPlayerEvent(ev, visibleActorIds);
      if (formatted) entries.push(formatted);
    }
    return entries;
  }

  const entries: Array<{ readonly tone: LogTone; readonly text: string }> = [];
  for (const ev of events) {
    const formatted = formatPlayerEvent(ev, visibleActorIds);
    if (formatted) entries.push(formatted);
  }
  return entries;
}

export function deriveDiscoveryMessages(
  before: PlayerObservation,
  after: PlayerObservation,
  knownEntityKeys: Set<string>,
): Array<{ readonly tone: LogTone; readonly text: string }> {
  if (before.currentFloor !== after.currentFloor) {
    return [];
  }

  const messages: Array<{ readonly tone: LogTone; readonly text: string }> = [];
  const prevEnemyIds = new Set(before.visibleEnemies.map((e) => e.id));

  for (const enemy of after.visibleEnemies) {
    if (prevEnemyIds.has(enemy.id)) continue;
    const key = `enemy:${enemy.id}`;
    const dist = chebyshevDistance(after.player.pos, enemy.pos);
    const dir = formatDirectionKo(after.player.pos, enemy.pos);
    if (knownEntityKeys.has(key)) {
      messages.push({
        tone: 'danger',
        text: `${enemy.name}이(가) 다시 시야에 나타났습니다 (${dir} ${dist}칸).`,
      });
    } else {
      knownEntityKeys.add(key);
      messages.push({
        tone: 'danger',
        text: `${enemy.name}을(를) 발견했습니다 (${dir} ${dist}칸)!`,
      });
    }
  }

  if (
    after.visibleRelicPos &&
    after.visible[after.visibleRelicPos.y]?.[after.visibleRelicPos.x]
  ) {
    const key = `relic:${after.currentFloor}`;
    if (!knownEntityKeys.has(key)) {
      knownEntityKeys.add(key);
      const dist = chebyshevDistance(after.player.pos, after.visibleRelicPos);
      const dir = formatDirectionKo(after.player.pos, after.visibleRelicPos);
      messages.push({
        tone: 'reward',
        text: `목표 유물 [${after.relicName}] 발견 (${dir} ${dist}칸)!`,
      });
    }
  }

  for (const g of after.visibleGroundItems) {
    if (!after.visible[g.pos.y]?.[g.pos.x]) continue;
    const key = `item:${g.item.id}`;
    if (!knownEntityKeys.has(key)) {
      knownEntityKeys.add(key);
      const dist = chebyshevDistance(after.player.pos, g.pos);
      const dir = formatDirectionKo(after.player.pos, g.pos);
      messages.push({
        tone: 'normal',
        text: `바닥에서 ${g.item.name} 발견 (${dir} ${dist}칸).`,
      });
    }
  }

  for (const enc of after.visibleEncounters) {
    if (!after.visible[enc.pos.y]?.[enc.pos.x]) continue;
    const key = `enc:${enc.id}`;
    if (!knownEntityKeys.has(key)) {
      knownEntityKeys.add(key);
      const dist = chebyshevDistance(after.player.pos, enc.pos);
      const dir = formatDirectionKo(after.player.pos, enc.pos);
      messages.push({
        tone: 'system',
        text: `조우 [${enc.name}] 발견 (${dir} ${dist}칸).`,
      });
    }
  }

  return messages;
}

/**
 * 현재 시야(obs.visible[y][x])에 실제로 보이는 위협·목표·아이템·계단·위험 지형을
 * 우선순위(적 → 발밑/목표/계단/조우 → 아이템/함정) 순으로 1~2줄 요약한다.
 * explored 상태만으로는 시야 요약에 포함하지 않는다.
 */
export function buildSurroundingsSummary(obs: PlayerObservation): string {
  const entries: string[] = [];
  const p = obs.player.pos;

  // 1. 시야 내 적
  const sortedEnemies = [...obs.visibleEnemies].sort(
    (a, b) => chebyshevDistance(p, a.pos) - chebyshevDistance(p, b.pos),
  );
  for (const enemy of sortedEnemies.slice(0, 2)) {
    const dist = chebyshevDistance(p, enemy.pos);
    const dir = formatDirectionKo(p, enemy.pos);
    entries.push(`${enemy.name}(${dir} ${dist}칸)`);
  }
  if (sortedEnemies.length > 2) {
    entries.push(`적 +${sortedEnemies.length - 2}명`);
  }

  // 2. 현재 시야 내 유물 / 조우
  if (
    obs.visibleRelicPos &&
    obs.visible[obs.visibleRelicPos.y]?.[obs.visibleRelicPos.x]
  ) {
    const dist = chebyshevDistance(p, obs.visibleRelicPos);
    const dir = formatDirectionKo(p, obs.visibleRelicPos);
    entries.push(
      dist === 0
        ? `유물 ${obs.relicName}(발밑)`
        : `유물 ${obs.relicName}(${dir} ${dist}칸)`,
    );
  }

  for (const enc of obs.visibleEncounters) {
    if (!obs.visible[enc.pos.y]?.[enc.pos.x]) continue;
    const dist = chebyshevDistance(p, enc.pos);
    const dir = formatDirectionKo(p, enc.pos);
    entries.push(
      dist === 0 ? `조우:${enc.name}(발밑)` : `조우:${enc.name}(${dir} ${dist}칸)`,
    );
  }

  // 3. 현재 시야 내 계단 & 위험 지형
  let stairsLabel: string | null = null;
  let hazardCount = 0;
  let nearestHazard: { label: string; pos: Coord } | null = null;
  for (let y = 0; y < obs.mapHeight; y += 1) {
    for (let x = 0; x < obs.mapWidth; x += 1) {
      if (!obs.visible[y]?.[x]) continue;
      const tile = obs.tiles[y]?.[x];
      if (!tile) continue;
      if (
        tile === 'stairs_down' ||
        tile === 'stairs_up' ||
        tile === 'stairs_exit'
      ) {
        const dist = chebyshevDistance(p, { x, y });
        const dir = formatDirectionKo(p, { x, y });
        const name =
          tile === 'stairs_exit'
            ? '탈출 계단'
            : tile === 'stairs_down'
              ? '아래층 계단'
              : '위층 계단';
        stairsLabel = sameCoord(p, { x, y })
          ? `${name}(발밑)`
          : `${name}(${dir} ${dist}칸)`;
      } else if (
        tile === 'fire_trap' ||
        tile === 'poison_cloud' ||
        tile === 'spike_trap'
      ) {
        hazardCount += 1;
        if (!nearestHazard) {
          nearestHazard = {
            label:
              tile === 'fire_trap'
                ? '화염 함정'
                : tile === 'poison_cloud'
                  ? '독구름'
                  : '가시 함정',
            pos: { x, y },
          };
        }
      }
    }
  }
  if (stairsLabel) entries.push(stairsLabel);

  // 4. 현재 시야 내 아이템
  const visibleItems = obs.visibleGroundItems.filter(
    (g) => obs.visible[g.pos.y]?.[g.pos.x],
  );
  if (visibleItems.length > 0) {
    const first = visibleItems[0]!;
    const dist = chebyshevDistance(p, first.pos);
    const dir = formatDirectionKo(p, first.pos);
    const base =
      dist === 0
        ? `${first.item.name}(발밑)`
        : `${first.item.name}(${dir} ${dist}칸)`;
    entries.push(
      visibleItems.length > 1
        ? `${base} 외 ${visibleItems.length - 1}개`
        : base,
    );
  }

  if (nearestHazard) {
    const dist = chebyshevDistance(p, nearestHazard.pos);
    const dir = formatDirectionKo(p, nearestHazard.pos);
    entries.push(
      hazardCount > 1
        ? `${nearestHazard.label}(${dir} ${dist}칸) 외 위험 ${hazardCount - 1}`
        : `${nearestHazard.label}(${dir} ${dist}칸)`,
    );
  }

  if (entries.length === 0) {
    return '주변 시야: 특이 사항 없음';
  }
  return `주변 시야: ${entries.slice(0, 4).join(' · ')}${entries.length > 4 ? ` (+${entries.length - 4}, x로 확인)` : ''}`;
}
