import { describe, expect, it } from 'vitest';
import { resolveKeyIntent } from '../src/ui/inputMode.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { GameActionSchema, projectObservation } from '../src/application/session.ts';
import {
  createBaseItemInstance,
  createNewRun,
  createRng,
  buildRunRecord,
  deserializeSave,
  getReforgeShardValue,
  MAX_INVENTORY_SIZE,
  rollEquipmentInstance,
  serializeSave,
  stepGame,
  type ItemRarity,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

function createForgeReadyState(seed: string, classId = 'warrior', shards = 0) {
  const base = createNewRun(seed, content, undefined, 'golden_abyss', classId);
  const floorIndex = base.floors.findIndex((floor) => floor.forge);
  const floor = base.floors[floorIndex];
  if (!floor?.forge) throw new Error('테스트 시드에 대장간이 없습니다.');
  const visible = Array.from({ length: floor.map.height }, () =>
    Array.from({ length: floor.map.width }, () => false),
  );
  return {
    floorIndex,
    forge: floor.forge,
    state: {
      ...base,
      currentFloor: floorIndex + 1,
      reforgeShards: shards,
      player: { ...base.player, pos: floor.forge.pos, inventory: [] },
      visible,
    },
  };
}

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

  it('상점에 판 장비는 골드만 주고 같은 아이템을 다시 분해할 수 없다', () => {
    const base = createNewRun('forge-sell-or-salvage', content, undefined, 'golden_abyss', 'warrior');
    const floorIndex = base.floors.findIndex((floor) => floor.shop);
    const floor = base.floors[floorIndex];
    const armorDef = content.items.get('leather_armor');
    if (!floor?.shop || !armorDef) throw new Error('테스트용 상점 또는 장비가 없습니다.');
    const item = createBaseItemInstance(armorDef, 'sold-instead-of-salvaged');
    const state = {
      ...base,
      currentFloor: floorIndex + 1,
      visible: base.visible.map((row) => row.map(() => false)),
      player: { ...base.player, pos: floor.shop.pos, inventory: [item] },
    };

    const sold = stepGame(state, { type: 'sell_item', itemId: item.id }, content);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.state.reforgeShards).toBe(0);
    expect(sold.state.player.inventory).toEqual([]);

    const salvage = stepGame(sold.state, { type: 'salvage_item', itemId: item.id }, content);
    expect(salvage.ok).toBe(false);
    if (!salvage.ok) expect(salvage.reason).toBe('item_not_found');
    expect(sold.state.reforgeShards).toBe(0);
  });

  it.each([
    ['common', 1],
    ['magic', 2],
    ['rare', 4],
    ['unique', 8],
  ] as const)('%s 장비는 정해진 양만큼만 분해된다', (rarity, amount) => {
    const base = createNewRun(`forge-salvage-${rarity}`, content, undefined, 'golden_abyss', 'warrior');
    const armorDef = content.items.get('leather_armor');
    expect(armorDef).toBeDefined();
    if (!armorDef) return;
    const armor = {
      ...createBaseItemInstance(armorDef, `salvage-${rarity}`),
      rarity: rarity satisfies ItemRarity,
    };
    const state = { ...base, player: { ...base.player, inventory: [armor] } };
    const result = stepGame(state, { type: 'salvage_item', itemId: armor.id }, content);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.reforgeShards).toBe(amount);
    expect(result.state.player.inventory).toEqual([]);
    expect(result.state.turn).toBe(state.turn);
    expect(result.state.rng).toEqual(state.rng);
  });

  it('소모품·착용 장비·없는 아이템·비활성 캠페인의 분해는 거부된다', () => {
    const base = createNewRun('forge-salvage-reject', content, undefined, 'golden_abyss', 'warrior');
    const potionDef = content.items.get('healing_potion');
    expect(potionDef).toBeDefined();
    if (!potionDef) return;
    const potion = createBaseItemInstance(potionDef, 'unsalvageable-potion');
    const withPotion = { ...base, player: { ...base.player, inventory: [potion] } };
    const cases = [
      { state: withPotion, itemId: potion.id, reason: 'item_not_salvageable' },
      { state: base, itemId: base.player.equippedWeapon?.id ?? '', reason: 'item_not_salvageable' },
      { state: base, itemId: 'missing', reason: 'item_not_found' },
      {
        state: createNewRun('forge-disabled', content, undefined, 'crypt_relic', 'warrior'),
        itemId: 'missing',
        reason: 'invalid_command',
      },
    ] as const;
    for (const entry of cases) {
      const result = stepGame(entry.state, { type: 'salvage_item', itemId: entry.itemId }, content);
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.reason).toBe(entry.reason);
      expect(entry.state.turn).toBe(0);
      expect(entry.state.reforgeShards ?? 0).toBe(0);
    }
  });

  it('장기 캠페인만 고정 Forge 제안을 받고 짧은 캠페인은 조각/UI 상태를 노출하지 않는다', () => {
    const longRun = createNewRun('forge-placement', content, undefined, 'golden_abyss', 'ranger');
    const forges = longRun.floors.filter((floor) => floor.forge);
    expect(forges).toHaveLength(3);
    expect(forges[0]?.depth).toBe(2);
    expect(forges[1]?.depth).toBeGreaterThanOrEqual(9);
    expect(forges[1]?.depth).toBeLessThanOrEqual(11);
    expect(forges[2]?.depth).toBeGreaterThanOrEqual(17);
    expect(forges[2]?.depth).toBeLessThanOrEqual(19);
    expect(forges.every((floor) => floor.forge?.offers.every((offer) => offer.choices.length === 3))).toBe(true);
    expect(forges[0]?.forge).toEqual(
      createNewRun('forge-placement', content, undefined, 'golden_abyss', 'ranger')
        .floors.find((floor) => floor.forge)?.forge,
    );

    const shortRun = createNewRun('forge-short', content, undefined, 'crypt_relic', 'warrior');
    expect(shortRun.reforgeEnabled).toBe(false);
    expect(shortRun.floors.every((floor) => !floor.forge)).toBe(true);
  });

  it('제작은 비용·장비·사용 횟수를 한 번에 반영하고 저장 후에도 재고를 보존한다', () => {
    const { state, forge, floorIndex } = createForgeReadyState('forge-craft-atomic', 'warrior', 5);
    const offer = forge.offers.find((entry) => entry.tier === 'magic')!;
    const chosen = offer.choices[0]!;
    const result = stepGame(
      state,
      { type: 'craft_forge_item', forgeId: forge.id, tier: offer.tier, itemId: chosen.id },
      content,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.turn).toBe(state.turn);
    expect(result.state.rng).toEqual(state.rng);
    expect(result.state.reforgeShards).toBe(0);
    expect(result.state.player.inventory.at(-1)).toEqual(chosen);
    expect(result.state.floors[floorIndex]?.forge?.remainingUses).toBe(0);
    expect(result.state.rewardHistory?.acquired.some((entry) => entry.defId === chosen.defId)).toBe(true);

    const loaded = deserializeSave(serializeSave(result.state));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.state.floors[floorIndex]?.forge).toEqual(result.state.floors[floorIndex]?.forge);
    expect(loaded.state.reforgeShards).toBe(0);
  });

  it('이전에 획득한 같은 고유 장비는 소지하지 않아도 재련으로 중복 제작할 수 없다', () => {
    const { state, forge } = createForgeReadyState('forge-unique-history');
    const offer = forge.offers.find((entry) => entry.tier === 'unique')!;
    const chosen = offer.choices[0]!;
    const priorAcquisition = {
      ...state,
      rewardHistory: {
        acquired: [{ defId: chosen.defId, signature: 'previous-run-item', isUnique: true }],
        presentedSignatures: [],
        declinedSignatures: [],
      },
      reforgeShards: offer.cost,
    };

    const result = stepGame(
      priorAcquisition,
      { type: 'craft_forge_item', forgeId: forge.id, tier: 'unique', itemId: chosen.id },
      content,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('이미 보유한 고유 장비');
    expect(priorAcquisition.reforgeShards).toBe(18);
    expect(priorAcquisition.floors[priorAcquisition.currentFloor - 1]?.forge?.remainingUses).toBe(1);
  });

  it('제작한 장비를 다시 분해해도 쓴 조각보다 적은 조각만 돌려받는다', () => {
    const { state, forge, floorIndex } = createForgeReadyState('forge-no-loop', 'warrior', 5);
    const offer = forge.offers.find((entry) => entry.tier === 'magic')!;
    const chosen = offer.choices[0]!;
    const crafted = stepGame(
      state,
      { type: 'craft_forge_item', forgeId: forge.id, tier: 'magic', itemId: chosen.id },
      content,
    );
    expect(crafted.ok).toBe(true);
    if (!crafted.ok) return;
    const salvaged = stepGame(
      crafted.state,
      { type: 'salvage_item', itemId: chosen.id },
      content,
    );
    expect(salvaged.ok).toBe(true);
    if (!salvaged.ok) return;
    expect(salvaged.state.reforgeShards).toBe(2);
    expect(salvaged.state.reforgeShards).toBeLessThan(offer.cost);
    expect(salvaged.state.floors[floorIndex]?.forge?.remainingUses).toBe(0);
    expect(getReforgeShardValue(chosen)).toBe(2);
  });

  it('보상을 조각으로 바꾸면 가방 만석이어도 한 번 수령하고 후보는 보유가 아닌 선택 제외로 기록한다', () => {
    const base = createNewRun('forge-reward-shards', content, undefined, 'golden_abyss', 'warrior');
    const choices = [
      createBaseItemInstance(content.items.get('leather_armor')!, 'reward-a'),
      createBaseItemInstance(content.items.get('short_sword')!, 'reward-b'),
    ];
    const filler = Array.from({ length: MAX_INVENTORY_SIZE }, (_, index) =>
      createBaseItemInstance(content.items.get('healing_potion')!, `reward-filler-${index}`),
    );
    const offer = {
      bossId: 'reward-test-boss',
      bossName: '보상 시험 보스',
      choices,
      shardAlternative: 4,
    };
    const state = {
      ...base,
      player: { ...base.player, inventory: filler },
      pendingBossReward: offer,
      reforgeShards: 0,
    };
    const result = stepGame(state, { type: 'claim_boss_reward_shards' }, content);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.turn).toBe(state.turn);
    expect(result.state.reforgeShards).toBe(4);
    expect(result.state.player.inventory).toEqual(filler);
    expect(result.state.pendingBossReward).toBeUndefined();
    expect(result.state.rewardHistory?.acquired).toEqual([]);
    expect(result.state.rewardHistory?.declinedSignatures).toHaveLength(2);
  });

  it('부족한 조각·만석 가방·사용한 대장간·위치 이탈은 비용과 사용 횟수를 보존한다', () => {
    const { state, forge, floorIndex } = createForgeReadyState('forge-craft-reject');
    const offer = forge.offers.find((entry) => entry.tier === 'rare')!;
    const chosen = offer.choices[0]!;
    const action = {
      type: 'craft_forge_item' as const,
      forgeId: forge.id,
      tier: offer.tier,
      itemId: chosen.id,
    };
    const poor = stepGame({ ...state, reforgeShards: offer.cost - 1 }, action, content);
    expect(poor.ok).toBe(false);
    if (!poor.ok) expect(poor.reason).toBe('insufficient_resource');

    const potionDef = content.items.get('healing_potion');
    expect(potionDef).toBeDefined();
    if (!potionDef) return;
    const full = {
      ...state,
      reforgeShards: offer.cost,
      player: {
        ...state.player,
        inventory: Array.from({ length: MAX_INVENTORY_SIZE }, (_, index) =>
          createBaseItemInstance(potionDef, `filler-${index}`),
        ),
      },
    };
    const fullResult = stepGame(full, action, content);
    expect(fullResult.ok).toBe(false);
    if (!fullResult.ok) expect(fullResult.reason).toBe('inventory_full');

    const spent = {
      ...state,
      reforgeShards: offer.cost,
      floors: state.floors.map((entry, index) =>
        index === floorIndex
          ? { ...entry, forge: { ...forge, remainingUses: 0 } }
          : entry,
      ),
    };
    const spentResult = stepGame(spent, action, content);
    expect(spentResult.ok).toBe(false);
    if (!spentResult.ok) expect(spentResult.message).toContain('제작 기회');

    const away = stepGame(
      { ...state, reforgeShards: offer.cost, player: { ...state.player, pos: state.floors[0]!.map.startPos } },
      action,
      content,
    );
    expect(away.ok).toBe(false);
    expect(state.reforgeShards).toBe(0);
    expect(state.turn).toBe(0);
  });

  it('v6 저장은 0조각으로 v7로 복원하고 Forge 없는 시나리오는 관찰에 표시하지 않는다', () => {
    const oldState = createNewRun('forge-save-migration', content, undefined, 'crypt_relic', 'warrior');
    const oldSave = {
      ...oldState,
      schemaVersion: 6,
      reforgeEnabled: undefined,
      reforgeShards: undefined,
    };
    const loaded = deserializeSave(JSON.stringify(oldSave));

    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.state.schemaVersion).toBe(7);
    expect(loaded.state.reforgeEnabled).toBe(false);
    expect(loaded.state.reforgeShards).toBe(0);
    expect(loaded.state.floors.every((floor) => !floor.forge)).toBe(true);

    const armorDef = content.items.get('leather_armor');
    expect(armorDef).toBeDefined();
    if (!armorDef) return;
    const withGear = {
      ...loaded.state,
      player: {
        ...loaded.state.player,
        inventory: [createBaseItemInstance(armorDef, 'non-forge-salvage-check')],
      },
    };
    const observation = projectObservation(withGear, content);
    expect(observation.reforgeEnabled).toBe(false);
    expect(observation.reforgeShards).toBeNull();
    expect(observation.visibleForge).toBeNull();
    expect(observation.legalActions.some((entry) => entry.kind === 'salvage_item')).toBe(false);
  });

  it('잊힌 왕국은 합류 관문에, 일곱 성채는 거점과 4인장 관문에 대장간을 둔다', () => {
    const forgotten = content.scenarios.get('forgotten_kingdom');
    const citadels = content.scenarios.get('seven_citadels');
    expect(forgotten?.graph?.nodes.filter((node) => node.placeForge).map((node) => node.id)).toEqual([
      'fk_city',
      'fk_royal_gate',
    ]);
    expect(citadels?.graph?.nodes.filter((node) => node.placeForge).map((node) => node.id)).toEqual([
      'sc_hub',
      'sc_demon_gate',
    ]);
    const hubRun = createNewRun('forge-citadels-hub', content, undefined, 'seven_citadels', 'ranger');
    expect(hubRun.floors[0]?.forge?.id).toBe('sc_hub');
    expect(getReforgeShardValue({ rarity: 'unique' })).toBeLessThan(18);
  });

  it('대장간 캠페인의 기록만 새 경제 그룹으로 분리한다', () => {
    const forgeRun = createNewRun('forge-record-group', content, undefined, 'golden_abyss', 'warrior');
    const shortRun = createNewRun('forge-record-group-short', content, undefined, 'crypt_relic', 'warrior');
    const forgeRecord = buildRunRecord({ ...forgeRun, status: 'victory' }, content);
    const shortRecord = buildRunRecord({ ...shortRun, status: 'victory' }, content);

    expect(forgeRecord?.rankingGroup).toBe('golden_abyss:combat-v2:rewards-v2:forge-v1');
    expect(shortRecord?.rankingGroup).toBe('crypt_relic:combat-v2:rewards-v2');
  });

  it('세션 경계는 재련 명령의 입력을 검증하고 미발견 대장간 후보는 관찰에 섞지 않는다', () => {
    expect(GameActionSchema.safeParse({ type: 'salvage_item', itemId: 'gear-1' }).success).toBe(true);
    expect(
      GameActionSchema.safeParse({
        type: 'craft_forge_item',
        forgeId: 'f2',
        tier: 'rare',
        itemId: 'forge-item',
      }).success,
    ).toBe(true);
    expect(
      GameActionSchema.safeParse({
        type: 'craft_forge_item',
        forgeId: 'f2',
        tier: 'common',
        itemId: 'forge-item',
      }).success,
    ).toBe(false);

    const { state, forge, floorIndex } = createForgeReadyState('forge-observation');
    const floor = state.floors[floorIndex]!;
    const explored = floor.explored.map((row) => [...row]);
    explored[forge.pos.y]![forge.pos.x] = true;
    const playerAtStart = {
      ...state,
      player: { ...state.player, pos: floor.map.startPos },
      floors: state.floors.map((entry, index) =>
        index === floorIndex ? { ...entry, explored } : entry,
      ),
    };
    const observation = projectObservation(playerAtStart, content);
    expect(observation.visibleForge).toEqual({ id: forge.id, pos: forge.pos });
    expect(observation.forgeHere).toBeNull();
    expect(JSON.stringify(observation)).not.toContain(forge.offers[0]!.choices[0]!.id);
  });

  it('키보드는 S로 분해를 요청하고 대장간 Enter의 기본 버튼 선택을 보존한다', () => {
    const key = (code: string, keyValue: string) => ({
      code,
      key: keyValue,
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      repeat: false,
      targetTagName: null,
    });
    expect(
      resolveKeyIntent({ kind: 'inventory', selectedItemId: 'gear-1' }, key('KeyS', 's')),
    ).toEqual({ kind: 'modal_salvage' });
    expect(resolveKeyIntent({ kind: 'play' }, key('KeyF', 'f'))).toEqual({
      kind: 'open_encounter',
    });
    expect(resolveKeyIntent({ kind: 'forge' }, key('Enter', 'Enter'))).toEqual({
      kind: 'none',
    });
  });

  it('종료된 런의 플레이어 관찰에는 재련 행동을 나열하지 않는다', () => {
    const { state } = createForgeReadyState('forge-terminal-actions');
    const observation = projectObservation({ ...state, status: 'victory' }, content);
    const legalKinds = observation.legalActions.map((entry) => entry.kind);

    expect(legalKinds).not.toContain('salvage_item');
    expect(legalKinds).not.toContain('claim_boss_reward_shards');
    expect(legalKinds).not.toContain('craft_forge_item');
  });
});
