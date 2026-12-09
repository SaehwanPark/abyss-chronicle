import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createNewRun,
  createRng,
  rollEquipmentInstance,
  stepGame,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('전리품 개편 L5: 재련 조각 경제 계약', () => {
  it('희귀 장비를 명시적으로 분해하면 4조각을 얻고 가방에서 제거되며 턴을 소비하지 않는다', () => {
    const base = createNewRun(
      'forge-salvage-contract',
      content,
      undefined,
      'golden_abyss',
      'warrior',
    );
    const armorDef = content.items.get('leather_armor');
    expect(armorDef).toBeDefined();
    if (!armorDef) return;

    const armor = rollEquipmentInstance(
      createRng('forge-salvage-item'),
      content,
      armorDef,
      5,
      'salvage-rare-armor',
      'rare',
    ).item;
    const state = {
      ...base,
      player: { ...base.player, inventory: [armor] },
    };

    const result = stepGame(
      state,
      { type: 'salvage_item', itemId: armor.id },
      content,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.turn).toBe(state.turn);
    expect(result.state.player.inventory).toEqual([]);
    expect(result.state.reforgeShards).toBe(4);
  });
});
