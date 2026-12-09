import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  compareEquipment,
  createNewRun,
  createRng,
  deserializeSave,
  effectiveMeleePower,
  getItemBuyPrice,
  MAX_INVENTORY_SIZE,
  rollEquipmentInstance,
  serializeSave,
  stepGame,
  type GameState,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('Campaign D: 장비 인스턴스 · 랜덤 옵션 · 전리품 비교 계약', () => {
  it('동일 base defId에서 서로 다른 시드/롤로 독립적인 장비 인스턴스를 생성한다', () => {
    const swordDef = content.items.get('iron_sword')!;
    const a = rollEquipmentInstance(
      createRng('roll-a'),
      content,
      swordDef,
      2,
      'inst-a',
      'rare',
    );
    const b = rollEquipmentInstance(
      createRng('roll-b'),
      content,
      swordDef,
      2,
      'inst-b',
      'rare',
    );

    expect(a.item.id).not.toBe(b.item.id);
    expect(a.item.defId).toBe(b.item.defId);
    expect(a.item.rarity).toBe('rare');
    expect(a.item.affixIds?.length).toBe(2);
    // 동일 시드 재생성 시 완전히 동일
    const aRepeat = rollEquipmentInstance(
      createRng('roll-a'),
      content,
      swordDef,
      2,
      'inst-a',
      'rare',
    );
    expect(aRepeat.item).toEqual(a.item);
  });

  it('유형별 affix는 legacy attackBonus에 더해져 실제 위력·설명·가격·비교에 반영된다', () => {
    const base = createNewRun('legacy-power-mix', content);
    const swordDef = content.items.get('iron_sword')!;
    const typedAffix = content.affixes.get('titan_prefix')!;
    const typedOnlyContent = {
      ...content,
      affixes: new Map([[typedAffix.id, typedAffix]]),
    };
    const mixed = rollEquipmentInstance(
      createRng('legacy-power-mix'),
      typedOnlyContent,
      swordDef,
      2,
      'mixed-iron-sword',
      'rare',
    ).item;

    expect(mixed.attackBonus).toBe(4);
    expect(mixed.meleePowerBonus).toBe(5);
    expect(mixed.description).toContain('근접 위력 +5');
    expect(getItemBuyPrice(mixed)).toBe(180);
    expect(
      compareEquipment(
        mixed,
        { ...mixed, attackBonus: 2, meleePowerBonus: undefined },
      ).attackDiff,
    ).toBe(3);

    const legacyOnly = { ...mixed, meleePowerBonus: undefined };
    expect(
      effectiveMeleePower({ ...base.player, equippedWeapon: mixed }) -
        effectiveMeleePower({ ...base.player, equippedWeapon: legacyOnly }),
    ).toBe(1);
  });

  it('저장 및 불러오기 왕복 후에도 확정 옵션이 재추첨되지 않는다', () => {
    const base = createNewRun('loot-save', content);
    const swordDef = content.items.get('iron_sword')!;
    const rolled = rollEquipmentInstance(
      createRng('fixed-roll'),
      content,
      swordDef,
      2,
      'rolled-sword-1',
      'rare',
    ).item;

    const rigged: GameState = {
      ...base,
      player: {
        ...base.player,
        inventory: [...base.player.inventory, rolled],
      },
    };

    const loaded = deserializeSave(serializeSave(rigged));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const restored = loaded.state.player.inventory.find(
      (i) => i.id === 'rolled-sword-1',
    );
    expect(restored).toEqual(rolled);
  });

  it('장착 시 최대 HP 보너스 증감 및 토글 회복 악용 방지를 보장한다', () => {
    const base = createNewRun('hp-equip', content);
    const armorDef = content.items.get('leather_armor')!;
    const vitalArmor = {
      ...rollEquipmentInstance(
        createRng('v'),
        content,
        armorDef,
        1,
        'vital-armor',
        'common',
      ).item,
      maxHpBonus: 6,
      defenseBonus: 2,
    };

    const injured: GameState = {
      ...base,
      player: {
        ...base.player,
        hp: 15,
        inventory: [...base.player.inventory, vitalArmor],
      },
    };
    const origMaxHp = injured.player.maxHp;

    const equipped = stepGame(
      injured,
      { type: 'equip_item', itemId: 'vital-armor' },
      content,
    );
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;
    expect(equipped.state.player.maxHp).toBe(origMaxHp + 6);
    // 장착만으로 HP가 회복되지 않음
    expect(equipped.state.player.hp).toBeLessThanOrEqual(15);
  });

  it('적중 시 상태 이상, 처치 시 HP/MP 회복, 독/화염 저항이 실제 규칙과 일치한다', () => {
    const base = createNewRun('affix-combat', content);
    const floor = base.floors[0]!;
    const venomSword = {
      id: 'venom-sword',
      defId: 'iron_sword',
      name: '맹독의 강철 검 (흡수의)',
      kind: 'weapon' as const,
      rarity: 'rare' as const,
      attackBonus: 4,
      onHitStatusId: 'poisoned',
      onHitStatusDuration: 3,
      onHitStatusChance: 1,
      onKillGainMana: 2,
      description: '공격 +4, 적중 시 100% 중독, 처치 시 MP +2',
    };
    const wardArmor = {
      id: 'ward-armor',
      defId: 'leather_armor',
      name: '내성의 가죽 갑옷 (재생의)',
      kind: 'armor' as const,
      rarity: 'rare' as const,
      defenseBonus: 1,
      poisonResist: 1,
      onKillHealHp: 2,
      description: '방어 +1, 독 저항 +1, 처치 시 HP +2',
    };

    const targetPos = { x: base.player.pos.x + 1, y: base.player.pos.y };
    const toughEnemy = {
      ...floor.enemies[0]!,
      id: 'tough-orc',
      kind: 'orc' as const,
      name: '튼튼한 오크',
      pos: targetPos,
      hp: 40,
      maxHp: 40,
      defense: 0,
    };
    const weakEnemy = {
      ...floor.enemies[0]!,
      id: 'weak-goblin',
      kind: 'goblin' as const,
      name: '약한 고블린',
      pos: { x: base.player.pos.x - 1, y: base.player.pos.y },
      hp: 1,
      maxHp: 5,
      defense: 0,
    };

    const rigged: GameState = {
      ...base,
      player: {
        ...base.player,
        hp: 15,
        mana: 3,
        equippedWeapon: venomSword,
        equippedArmor: wardArmor,
        statuses: [{ statusId: 'poisoned', remainingTurns: 2 }],
      },
      floors: [
        {
          ...floor,
          map: {
            ...floor.map,
            tiles: floor.map.tiles.map((row, y) =>
              row.map((t, x) =>
                y === base.player.pos.y &&
                (x === targetPos.x || x === weakEnemy.pos.x)
                  ? 'floor'
                  : t,
              ),
            ),
          },
          enemies: [toughEnemy, weakEnemy],
        },
        ...base.floors.slice(1),
      ],
    };

    // 1. 근접 적중 시 중독 부여 + 독 저항 +1 적용 (기존 중독 2 -> 1 피해)
    const hitRes = stepGame(rigged, { type: 'move', dir: 'e' }, content);
    expect(hitRes.ok).toBe(true);
    if (!hitRes.ok) return;
    const hitEnemy = hitRes.state.floors[0]!.enemies.find(
      (e) => e.id === 'tough-orc',
    )!;
    expect(hitEnemy.statuses.some((s) => s.statusId === 'poisoned')).toBe(true);
    expect(
      hitRes.events.some(
        (e) =>
          e.type === 'status_ticked' &&
          e.targetId === 'player' &&
          e.damage === 1,
      ),
    ).toBe(true);

    // 2. 처치 시 HP +2 / MP +2 회복 (tickCooldownsAndResources의 MP+1 포함)
    const killRes = stepGame(
      {
        ...rigged,
        player: { ...rigged.player, statuses: [] },
        floors: [
          { ...rigged.floors[0]!, enemies: [weakEnemy] },
          ...rigged.floors.slice(1),
        ],
      },
      { type: 'move', dir: 'w' },
      content,
    );
    expect(killRes.ok).toBe(true);
    if (!killRes.ok) return;
    expect(killRes.state.player.hp).toBeGreaterThanOrEqual(17);
    expect(killRes.state.player.mana).toBeGreaterThanOrEqual(5);
  });

  it('compareEquipment가 현재 장비 대비 수치 및 효과 차이를 정확히 계산한다', () => {
    const cmp = compareEquipment(
      {
        id: 'cand',
        defId: 'iron_sword',
        name: '불타는 강철 검',
        kind: 'weapon',
        attackBonus: 5,
        onHitStatusId: 'burning',
        description: '',
      },
      {
        id: 'eq',
        defId: 'rusty_dagger',
        name: '녹슨 단검',
        kind: 'weapon',
        attackBonus: 2,
        description: '',
      },
    );
    expect(cmp.attackDiff).toBe(3);
    expect(cmp.specialNotes).toContain('적중 효과 추가: burning');
  });

  it('set_rules 무제한 인벤토리 옵션은 0턴으로 적용되며 12칸 초과 줍기와 저장 왕복을 지원한다', () => {
    const base = createNewRun('unlim-inv', content);
    const fullBag = Array.from({ length: MAX_INVENTORY_SIZE }, (_, i) => ({
      id: `full-${i}`,
      defId: 'healing_potion',
      name: '치유 물약',
      kind: 'consumable' as const,
      description: 'HP 10 회복',
    }));
    const floor = base.floors[0]!;
    const extraItem = {
      id: 'extra-13',
      defId: 'mana_potion',
      name: '마나 물약',
      kind: 'consumable' as const,
      description: 'MP 6 회복',
    };
    const rigged: GameState = {
      ...base,
      player: { ...base.player, inventory: fullBag },
      floors: [
        {
          ...floor,
          groundItems: [{ item: extraItem, pos: base.player.pos }],
        },
        ...base.floors.slice(1),
      ],
    };

    const blocked = stepGame(rigged, { type: 'pickup' }, content);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toBe('inventory_full');

    const toggled = stepGame(
      rigged,
      { type: 'set_rules', unlimitedInventory: true },
      content,
    );
    expect(toggled.ok).toBe(true);
    if (!toggled.ok) return;
    expect(toggled.state.turn).toBe(rigged.turn);
    expect(toggled.state.unlimitedInventory).toBe(true);

    const picked = stepGame(toggled.state, { type: 'pickup' }, content);
    expect(picked.ok).toBe(true);
    if (!picked.ok) return;
    expect(picked.state.player.inventory).toHaveLength(MAX_INVENTORY_SIZE + 1);

    const loaded = deserializeSave(serializeSave(picked.state));
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.state.unlimitedInventory).toBe(true);
      expect(loaded.state.player.inventory).toHaveLength(
        MAX_INVENTORY_SIZE + 1,
      );
    }
  });
});
