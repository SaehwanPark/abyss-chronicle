import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { projectObservation } from '../src/application/session.ts';
import {
  createBaseItemInstance,
  createNewRun,
  deserializeSave,
  effectiveDefense,
  effectiveMeleePower,
  effectiveRangedPower,
  effectiveSpellPower,
  effectiveStats,
  previewEquipmentChange,
  stepGame,
  serializeSave,
  type EquipmentItemInstance,
  type GameState,
} from '../src/engine/index.ts';
import { getInventoryDisplayItems, ItemPresentation } from '../src/ui/ItemPresentation.tsx';

const content = getNodeContentPack();

describe('L1 장착 결과 프리뷰 계약', () => {
  it('실제 장착과 같은 슬롯 교체·능력치 계산·자원 clamp를 프리뷰하고 입력을 보존한다', () => {
    const base = createNewRun('l1-preview-clamp', content, undefined, 'crypt_relic', 'warrior');
    const oldArmor = {
      ...createBaseItemInstance(content.items.get('leather_armor')!, 'old-armor'),
      kind: 'armor',
      maxHpBonus: 60,
      maxManaBonus: 8,
      maxStaminaBonus: 8,
    } satisfies EquipmentItemInstance;
    const candidate = {
      ...createBaseItemInstance(content.items.get('leather_armor')!, 'new-armor'),
      kind: 'armor',
      strBonus: 1,
      dexBonus: 1,
      intBonus: 1,
      defenseBonus: 2,
      poisonResist: 2,
      fireResist: 1,
    } satisfies EquipmentItemInstance;
    const player = {
      ...base.player,
      stats: { str: 9, dex: 9, int: 9 },
      baseMaxHp: 40,
      baseMaxMana: 20,
      baseMaxStamina: 20,
      maxHp: 104,
      hp: 95,
      maxMana: 32,
      mana: 30,
      maxStamina: 32,
      stamina: 30,
      equippedArmor: oldArmor,
      inventory: [candidate],
    };
    const playerBefore = structuredClone(player);
    const preview = previewEquipmentChange(player, candidate, content);

    expect(preview.slot).toBe('armor');
    expect(preview.after.stats).toEqual({ str: 10, dex: 10, int: 10 });
    expect(preview.after.meleePower).toBe(preview.before.meleePower + 1);
    expect(preview.after.maxHp).toBe(45);
    expect(preview.after.hp).toBe(45);
    expect(preview.after.maxMana).toBe(25);
    expect(preview.after.mana).toBe(25);
    expect(preview.after.maxStamina).toBe(25);
    expect(preview.after.stamina).toBe(25);
    expect(player).toEqual(playerBefore);

    const floorIndex = base.currentFloor - 1;
    const state: GameState = {
      ...base,
      player,
      floors: base.floors.map((floor, idx) =>
        idx === floorIndex ? { ...floor, enemies: [] } : floor,
      ),
    };
    const equipped = stepGame(
      state,
      { type: 'equip_item', itemId: candidate.id },
      content,
    );
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;

    expect(equipped.state.player.equippedArmor?.id).toBe(candidate.id);
    expect(equipped.state.player.maxHp).toBe(preview.after.maxHp);
    expect(equipped.state.player.hp).toBe(preview.after.hp);
    expect(effectiveStats(equipped.state.player)).toEqual(preview.after.stats);
    expect(effectiveMeleePower(equipped.state.player)).toBe(preview.after.meleePower);
    expect(effectiveRangedPower(equipped.state.player)).toBe(preview.after.rangedPower);
    expect(effectiveSpellPower(equipped.state.player)).toBe(preview.after.spellPower);
    expect(effectiveDefense(equipped.state.player, content)).toBe(preview.after.defense);
  });

  it('단검의 높은 능력치 스케일, 중갑 페널티 양방향, legacy 위력을 계산한다', () => {
    const rogue = createNewRun('l1-preview-dagger', content, undefined, 'crypt_relic', 'rogue');
    const meleeWeapon = {
      ...createBaseItemInstance(content.items.get('short_sword')!, 'preview-melee'),
      kind: 'weapon',
    } satisfies EquipmentItemInstance;
    const dagger = {
      ...createBaseItemInstance(content.items.get('rusty_dagger')!, 'preview-dagger'),
      kind: 'weapon',
      dexBonus: 1,
    } satisfies EquipmentItemInstance;
    const daggerPlayer = {
      ...rogue.player,
      stats: { str: 9, dex: 10, int: 4 },
      equippedWeapon: meleeWeapon,
      equippedArmor: null,
    };
    const daggerPreview = previewEquipmentChange(daggerPlayer, dagger, content);
    expect(daggerPreview.after.stats).toEqual({ str: 9, dex: 11, int: 4 });
    expect(daggerPreview.after.meleePower).toBe(daggerPreview.before.meleePower + 1);

    const ranger = createNewRun('l1-preview-heavy', content, undefined, 'crypt_relic', 'ranger');
    const lightArmor = {
      ...createBaseItemInstance(content.items.get('leather_armor')!, 'preview-light'),
      kind: 'armor',
      armorWeight: 'light',
      dexBonus: 0,
    } satisfies EquipmentItemInstance;
    const heavyArmor = {
      ...createBaseItemInstance(content.items.get('plate_armor')!, 'preview-heavy'),
      kind: 'armor',
      armorWeight: 'heavy',
      strBonus: 0,
      maxHpBonus: 0,
    } satisfies EquipmentItemInstance;
    const rangerPlayer = {
      ...ranger.player,
      stats: { str: 8, dex: 10, int: 10 },
      equippedArmor: lightArmor,
    };
    const heavyPreview = previewEquipmentChange(rangerPlayer, heavyArmor, content);
    expect(heavyPreview.after.rangedPower).toBe(heavyPreview.before.rangedPower - 2);
    expect(heavyPreview.after.spellPower).toBe(heavyPreview.before.spellPower - 2);
    const lightPreview = previewEquipmentChange(
      { ...rangerPlayer, equippedArmor: heavyArmor },
      lightArmor,
      content,
    );
    expect(lightPreview.after.rangedPower).toBe(lightPreview.before.rangedPower + 2);
    expect(lightPreview.after.spellPower).toBe(lightPreview.before.spellPower + 2);

    const legacyPlayer = {
      ...rogue.player,
      stats: undefined,
      attack: 10,
      equippedWeapon: null,
    };
    const legacyWeapon = {
      ...createBaseItemInstance(content.items.get('short_sword')!, 'preview-legacy'),
      kind: 'weapon',
      attackBonus: 3,
    } satisfies EquipmentItemInstance;
    const legacyPreview = previewEquipmentChange(legacyPlayer, legacyWeapon, content);
    expect(legacyPreview.before.meleePower).toBe(10);
    expect(legacyPreview.after.meleePower).toBe(13);
  });

  it('같은 상태 효과의 확률·기간 변화와 사격·광역 기능을 전달한다', () => {
    const base = createNewRun('l1-preview-effects', content, undefined, 'crypt_relic', 'warrior');
    const oldWeapon = {
      ...createBaseItemInstance(content.items.get('iron_sword')!, 'old-weapon'),
      kind: 'weapon',
      onHitStatusId: 'poisoned',
      onHitStatusChance: 0.35,
      onHitStatusDuration: 2,
      extraMeleeHit: 1,
      shootPierceCount: 1,
      aoeRadiusBonus: 1,
    } satisfies EquipmentItemInstance;
    const candidate = {
      ...createBaseItemInstance(content.items.get('hunting_bow')!, 'new-bow'),
      kind: 'weapon',
      range: 7,
      onHitStatusId: 'poisoned',
      onHitStatusChance: 0.5,
      onHitStatusDuration: 3,
      shootPierceCount: 2,
      aoeRadiusBonus: 2,
    } satisfies EquipmentItemInstance;
    const player = {
      ...base.player,
      skills: ['flame_nova'],
      equippedWeapon: oldWeapon,
    };

    const preview = previewEquipmentChange(player, candidate, content);
    const onHitChange = preview.effectChanges.find(
      (effect) => effect.key === 'weapon.onHitStatus',
    );
    const oldSkill = preview.before.skills.find((skill) => skill.id === 'flame_nova');
    const newSkill = preview.after.skills.find((skill) => skill.id === 'flame_nova');

    expect(preview.before.canShoot).toBe(false);
    expect(preview.after.canShoot).toBe(true);
    expect(preview.after.shootRange).toBe(7);
    expect(onHitChange).toMatchObject({
      kind: 'changed',
      beforeValue: expect.stringContaining('35%'),
      afterValue: expect.stringContaining('50%'),
    });
    expect(onHitChange?.afterValue).toContain('3턴');
    expect(preview.effectChanges).toContainEqual(
      expect.objectContaining({
        key: 'weapon.extraMeleeHit',
        kind: 'lost',
      }),
    );
    expect(oldSkill?.range).toBe(newSkill?.range);
    expect(oldSkill?.aoe?.shape).toBe('burst');
    expect(newSkill?.aoe?.shape).toBe('burst');
    if (oldSkill?.aoe?.shape !== 'burst' || newSkill?.aoe?.shape !== 'burst') {
      throw new Error('Expected flame_nova to expose a burst area preview.');
    }
    expect(newSkill.aoe.radius).toBe(oldSkill.aoe.radius + 1);
  });

  it('관찰에는 소유·발견·보상 장비 프리뷰만 포함하고 미발견 상점 재고는 숨긴다', () => {
    const base = createNewRun('l1-preview-observation', content);
    const floorIndex = base.currentFloor - 1;
    const floor = base.floors[floorIndex]!;
    const inventoryItem = {
      ...createBaseItemInstance(content.items.get('iron_sword')!, 'owned-preview'),
      kind: 'weapon',
    } satisfies EquipmentItemInstance;
    const rewardItem = {
      ...createBaseItemInstance(content.items.get('plate_armor')!, 'reward-preview'),
      kind: 'armor',
    } satisfies EquipmentItemInstance;
    const hiddenShopItem = {
      ...createBaseItemInstance(content.items.get('hunting_bow')!, 'hidden-shop-preview'),
      kind: 'weapon',
    } satisfies EquipmentItemInstance;
    const shopPos = { x: floor.map.width - 1, y: floor.map.height - 1 };
    const shop = {
      id: 'hidden-shop',
      name: '숨은 상점',
      pos: shopPos,
      stock: [{ item: hiddenShopItem, price: 100, sold: false }],
    };
    const hiddenFloor = {
      ...floor,
      shop,
      explored: floor.explored.map((row, y) =>
        row.map((explored, x) =>
          x === shopPos.x && y === shopPos.y ? false : explored,
        ),
      ),
    };
    const state: GameState = {
      ...base,
      player: { ...base.player, inventory: [inventoryItem] },
      pendingBossReward: {
        bossId: 'test-boss',
        bossName: '시험 보스',
        choices: [rewardItem],
      },
      floors: base.floors.map((entry, idx) =>
        idx === floorIndex ? hiddenFloor : entry,
      ),
    };

    const hiddenObservation = projectObservation(state, content);
    const hiddenPreviewIds = hiddenObservation.equipmentPreviews.map((item) => item.itemId);
    expect(hiddenObservation.visibleShop).toBeNull();
    expect(hiddenPreviewIds).toContain(inventoryItem.id);
    expect(hiddenPreviewIds).toContain(rewardItem.id);
    expect(hiddenPreviewIds).not.toContain(hiddenShopItem.id);

    const visibleFloor = {
      ...hiddenFloor,
      explored: hiddenFloor.explored.map((row, y) =>
        row.map((explored, x) =>
          x === shopPos.x && y === shopPos.y ? true : explored,
        ),
      ),
    };
    const visibleState: GameState = {
      ...state,
      floors: state.floors.map((entry, idx) =>
        idx === floorIndex ? visibleFloor : entry,
      ),
    };
    const visibleObservation = projectObservation(visibleState, content);
    expect(visibleObservation.visibleShop?.id).toBe(shop.id);
    expect(
      visibleObservation.equipmentPreviews.map((item) => item.itemId),
    ).toContain(hiddenShopItem.id);
  });

  it('가방 표시 순서는 소모품 우선이고 각 분류 안의 원래 순서를 보존한다', () => {
    const items = [
      createBaseItemInstance(content.items.get('leather_armor')!, 'armor-first'),
      createBaseItemInstance(content.items.get('healing_potion')!, 'potion-first'),
      createBaseItemInstance(content.items.get('iron_sword')!, 'weapon-second'),
      createBaseItemInstance(content.items.get('mana_potion')!, 'potion-second'),
    ];

    expect(getInventoryDisplayItems(items).map((item) => item.id)).toEqual([
      'potion-first',
      'potion-second',
      'armor-first',
      'weapon-second',
    ]);
  });

  it('저장 왕복에서도 타격·관통·광역 효과를 보존해 프리뷰가 실제 장비를 반영한다', () => {
    const base = createNewRun('l1-preview-save', content);
    const uniqueWeapon = {
      ...createBaseItemInstance(content.items.get('iron_sword')!, 'effect-save'),
      kind: 'weapon',
      extraMeleeHit: 1,
      shootPierceCount: 2,
      aoeRadiusBonus: 1,
    } satisfies EquipmentItemInstance;
    const state: GameState = {
      ...base,
      player: { ...base.player, inventory: [uniqueWeapon] },
    };

    const loaded = deserializeSave(serializeSave(state));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.state.player.inventory[0]).toMatchObject({
      extraMeleeHit: 1,
      shootPierceCount: 2,
      aoeRadiusBonus: 1,
    });
  });

  it('공통 표시 모델은 소모품 복합 효과를 모두 보여 주고 장비 프리뷰는 직업 주력을 사용한다', () => {
    const potion = {
      ...createBaseItemInstance(content.items.get('healing_potion')!, 'combined-potion'),
      healAmount: 6,
      manaAmount: 3,
      cleansesStatuses: true,
    };
    const potionMarkup = renderToStaticMarkup(
      createElement(ItemPresentation, {
        item: potion,
        classId: 'warrior',
      }),
    );
    expect(potionMarkup).toContain('HP +6 회복');
    expect(potionMarkup).toContain('MP +3 회복');
    expect(potionMarkup).toContain('상태 이상 해제');

    const base = createNewRun('l1-preview-render', content, undefined, 'crypt_relic', 'ranger');
    const bow = {
      ...createBaseItemInstance(content.items.get('hunting_bow')!, 'render-bow'),
      kind: 'weapon',
      range: 7,
      rarity: 'rare',
    } satisfies EquipmentItemInstance;
    const preview = previewEquipmentChange(base.player, bow, content);
    const equipmentMarkup = renderToStaticMarkup(
      createElement(ItemPresentation, {
        item: bow,
        classId: 'ranger',
        preview,
      }),
    );
    expect(equipmentMarkup).toContain('희귀');
    expect(equipmentMarkup).toContain('원거리 위력');
    expect(equipmentMarkup).toContain('기본 사격 가능');
    expect(equipmentMarkup).not.toContain('종합 점수');

    const skill = {
      id: 'resource-test',
      name: '회전 강타',
      target: 'self' as const,
      range: 1,
      staminaCost: 5,
      manaCost: 0,
      hasResources: true,
    };
    const resourcePreview = {
      ...preview,
      before: { ...preview.before, skills: [skill] },
      after: {
        ...preview.after,
        skills: [{ ...skill, hasResources: false }],
      },
    };
    const resourceMarkup = renderToStaticMarkup(
      createElement(ItemPresentation, {
        item: bow,
        classId: 'ranger',
        preview: resourcePreview,
      }),
    );
    expect(resourceMarkup).toContain('회전 강타 자원 부족');
    expect(resourceMarkup).not.toContain('회전 강타 사용 가능');
  });
});
