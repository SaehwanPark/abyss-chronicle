import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getBrowserContentPack } from '../src/content/browserPack.ts';
import {
  computeCameraOffset,
  getCameraTileBounds,
  screenToTile,
} from '../src/renderer/camera.ts';
import { getValidTargetCandidates } from '../src/ui/inputMode.ts';
import {
  buildSurroundingsSummary,
  MAX_LOG_MESSAGES,
} from '../src/ui/messageLog.ts';

describe('UI/UX 콘텐츠 확장 스트레스 게이트 (#27)', () => {
  it('맵 양 축 2배 크기에서도 카메라 오프셋·역변환·타일 범위 계산이 정확하다', () => {
    const mapWidth = 96;
    const mapHeight = 64;
    const focus = { x: 70, y: 48 };
    const offset = computeCameraOffset({
      focusTile: focus,
      mapWidth,
      mapHeight,
      viewportWidth: 1280,
      viewportHeight: 720,
      tileSize: 32,
    });
    const bounds = getCameraTileBounds(offset, 1280, 720, 1, 32, mapWidth, mapHeight);
    expect(bounds.minX).toBeGreaterThanOrEqual(0);
    expect(bounds.maxX).toBeLessThan(mapWidth);
    expect(focus.x).toBeGreaterThanOrEqual(bounds.minX);
    expect(focus.x).toBeLessThanOrEqual(bounds.maxX);
    expect(focus.y).toBeGreaterThanOrEqual(bounds.minY);
    expect(focus.y).toBeLessThanOrEqual(bounds.maxY);

    const screenX = (focus.x + 0.5) * 32 + offset.x;
    const screenY = (focus.y + 0.5) * 32 + offset.y;
    expect(screenToTile(screenX, screenY, offset, 1, 32, mapWidth, mapHeight)).toEqual(
      focus,
    );
  });

  it('다수 적(12명)·긴 한글 이름·다수 아이템 환경에서도 시야 요약은 축약되고 타겟 후보는 결정적이다', () => {
    const content = getBrowserContentPack();
    const session = new GameSession('stress-test', content, undefined, 'crypt_relic', 'pyromancer');
    const base = session.observe();
    const p = base.player.pos;

    const allVisible = base.visible.map((r) => r.map(() => true));
    const enemies = Array.from({ length: 12 }, (_, idx) => ({
      ...base.player,
      id: `stress-enemy-${idx}`,
      kind: 'orc' as const,
      name: `고대의 붉은 심연 화염을 두른 오크 대족장 ${idx + 1}호`,
      pos: {
        x: Math.min(base.mapWidth - 1, p.x + 1 + (idx % 4)),
        y: Math.min(base.mapHeight - 1, p.y + Math.floor(idx / 4)),
      },
      hp: 20,
      maxHp: 20,
      attack: 5,
      statuses: [],
    }));

    const stressObs = {
      ...base,
      visible: allVisible,
      visibleEnemies: enemies,
    };

    const summary = buildSurroundingsSummary(stressObs);
    expect(summary).toContain('주변 시야:');
    expect(summary).toContain('적 +10명');

    const rangedSkill = stressObs.skills.find((s) => s.range >= 3);
    expect(rangedSkill).toBeDefined();
    const candidates = getValidTargetCandidates(stressObs, rangedSkill!);
    expect(candidates.length).toBeGreaterThan(0);
    for (let i = 1; i < candidates.length; i += 1) {
      expect(candidates[i]!.distance).toBeGreaterThanOrEqual(
        candidates[i - 1]!.distance,
      );
    }
    expect(MAX_LOG_MESSAGES).toBe(300);
  });
});
