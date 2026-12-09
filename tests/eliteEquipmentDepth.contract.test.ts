import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createNewRun,
  getCurrentFloorState,
  stepGame,
} from '../src/engine/index.ts';

describe('정예 장비 진행 단계 계약', () => {
  it('1층 정예는 기본 정의의 minDepth가 지난 장비를 떨어뜨리지 않는다', () => {
    const content = getNodeContentPack();
    const base = createNewRun(
      'elite-early-1',
      content,
      undefined,
      'deep_campaign',
      'warrior',
    );
    const floor = getCurrentFloorState(base);
    const adjacentTiles = [
      { dir: 'n' as const, x: base.player.pos.x, y: base.player.pos.y - 1 },
      { dir: 'e' as const, x: base.player.pos.x + 1, y: base.player.pos.y },
      { dir: 's' as const, x: base.player.pos.x, y: base.player.pos.y + 1 },
      { dir: 'w' as const, x: base.player.pos.x - 1, y: base.player.pos.y },
    ];
    const target = adjacentTiles.find(
      (candidate) => floor.map.tiles[candidate.y]?.[candidate.x] === 'floor',
    );
    const template = floor.enemies[0];

    expect(floor.depth).toBe(1);
    expect(target).toBeDefined();
    expect(template).toBeDefined();
    if (!target || !template) return;

    const elite = {
      ...template,
      id: 'repro-elite',
      pos: { x: target.x, y: target.y },
      hp: 1,
      maxHp: 1,
      level: 1,
      tier: 'elite' as const,
      eliteTrait: 'berserk' as const,
      isBoss: false,
    };
    const state = {
      ...base,
      floors: [{ ...floor, enemies: [elite] }, ...base.floors.slice(1)],
    };

    const result = stepGame(
      state,
      { type: 'use_skill', skillId: 'cleave_strike', target: elite.pos },
      content,
    );
    const repeated = stepGame(
      state,
      { type: 'use_skill', skillId: 'cleave_strike', target: elite.pos },
      content,
    );

    expect(result.ok).toBe(true);
    expect(repeated).toEqual(result);
    if (!result.ok) return;
    const drop = getCurrentFloorState(result.state).groundItems.find(
      (groundItem) => groundItem.item.id === 'elite-drop-repro-elite',
    );
    expect(drop).toBeDefined();
    if (!drop) return;
    const def = content.items.get(drop.item.defId);
    expect(def?.isUnique).not.toBe(true);
    expect(def?.minDepth).toBeLessThanOrEqual(floor.equipmentStage ?? floor.depth);
    expect(['magic', 'rare']).toContain(drop.item.rarity);
  });

  it('일반 바닥과 상점 장비는 비고유 기본 정의만 현재 공급 단계까지 제공한다', () => {
    const content = getNodeContentPack();
    const run = createNewRun(
      'standard-gear-stage-1',
      content,
      undefined,
      'deep_campaign',
      'warrior',
    );

    for (const floor of run.floors) {
      const stage = floor.equipmentStage ?? floor.depth;
      const supplied = [
        ...floor.groundItems.map((groundItem) => groundItem.item),
        ...(floor.shop?.stock
          .filter((stock) => stock.item.kind === 'weapon' || stock.item.kind === 'armor')
          .map((stock) => stock.item) ?? []),
      ];
      for (const item of supplied) {
        const def = content.items.get(item.defId);
        expect(def?.isUnique).not.toBe(true);
        expect(def?.minDepth).toBeLessThanOrEqual(stage);
      }
    }
  });
});
