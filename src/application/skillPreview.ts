import { hasLineOfSight } from '../engine/fov.ts';
import { resolveSkillAreaAndTargets, skillAllowsEmptyTile } from '../engine/tactics.ts';
import { chebyshevDistance, sameCoord, type Coord } from '../engine/types.ts';
import type { observeExperimentalClock } from './experimentalClock.ts';

type View = ReturnType<typeof observeExperimentalClock>['observation'];
export type Skill = View['skills'][number];
export interface Preview {
  skill: Skill;
  center: Coord | undefined;
  error: string;
  tiles: readonly Coord[];
  targets: readonly string[];
  uncertain: boolean;
}

/** 알려지지 않은 지형은 차단하고 관찰 가능한 적만 세어 실제 명중과 구분한다. */
export function previewSkill(view: View, skill: Skill, cursor?: Coord): Preview {
  const origin = view.player.pos;
  const center = skill.target === 'self' ? origin : cursor;
  const invalid = (error: string): Preview => ({ skill, center, error, tiles: [], targets: [], uncertain: false });
  if (!skill.usableNow) return invalid(skill.cooldownRemaining ? '재사용 대기 중' : '자원 부족');
  if (!center) return invalid('바닥을 조준하세요');
  const distance = chebyshevDistance(origin, center);
  if (skill.target !== 'self' && (!distance || distance > skill.range)) return invalid('사거리 밖');
  if (!view.visible[center.y]?.[center.x]) return invalid('시야 밖');
  const tile = view.tiles[center.y]?.[center.x];
  if (!tile || tile === 'wall' || tile === 'unknown') return invalid('막힌 타일');
  const map = {
    startPos: origin, width: view.tiles[0]?.length ?? 0, height: view.tiles.length,
    tiles: view.tiles.map(row => row.map(t => t === 'unknown' ? 'wall' as const : t)),
  };
  if (skill.requiresLos && !hasLineOfSight(map, origin, center)) return invalid('시야선 차단');
  if (skill.target !== 'self' && !skillAllowsEmptyTile(skill) &&
    !view.visibleEnemies.some(e => sameCoord(e.pos, center))) return invalid('적이 필요합니다');
  const area = resolveSkillAreaAndTargets({ map, skill, targetPos: center, playerPos: origin, enemies: view.visibleEnemies });
  if (skill.aoe?.shape === 'visible_multi' && !area.targetEnemies.length) return invalid('적이 필요합니다');
  const radius = skill.aoe?.shape === 'burst' || skill.aoe?.shape === 'around_self' ? skill.aoe.radius : 0;
  const uncertain = view.tiles.some((row, y) => row.some((_, x) =>
    Math.max(Math.abs(x - center.x), Math.abs(y - center.y)) <= radius && !view.visible[y]?.[x]));
  return { skill, center, error: '', tiles: area.areaTiles, targets: area.targetEnemies.map(e => e.id), uncertain };
}
