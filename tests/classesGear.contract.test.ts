import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  compareEquipment,
  createBaseItemInstance,
  createNewRun,
  createRng,
  effectiveRangedPower,
  effectiveSpellPower,
  getCurrentFloorState,
  rollEquipmentInstance,
  stepGame,
  type GameState,
} from '../src/engine/index.ts';
import { simulateRun } from '../tools/playtest.ts';

const content = getNodeContentPack();

describe('5직업 분화·장비 전문화·보스 보상 계약 (#60 Slice B)', () => {
  it('순수 3직업(전사/사냥꾼/화염 술사)과 혼합 2직업(독살자/성기사)이 고유 시작 장비·스킬·성장치를 가진다', () => {
    expect(content.classes.size).toBe(5);

    const warrior = createNewRun('b-w', content, 1, 'crypt_relic', 'warrior');
    const ranger = createNewRun('b-rng', content, 1, 'crypt_relic', 'ranger');
    const pyro = createNewRun('b-pyro', content, 1, 'crypt_relic', 'pyromancer');
    const rogue = createNewRun('b-rog', content, 1, 'crypt_relic', 'rogue');
    const paladin = createNewRun('b-pal', content, 1, 'crypt_relic', 'paladin');

    expect(warrior.player.equippedWeapon?.weaponType).toBe('melee');
    expect(ranger.player.equippedWeapon?.weaponType).toBe('bow');
    expect(pyro.player.equippedWeapon?.weaponType).toBe('staff');
    expect(rogue.player.equippedWeapon?.weaponType).toBe('dagger');
    expect(paladin.player.equippedWeapon?.weaponType).toBe('melee');

    expect(ranger.player.skills).toContain('aimed_shot');
    expect(pyro.player.skills).not.toContain('iron_guard');
    expect(warrior.player.skills).not.toContain('holy_smite');
  });

  it('중갑은 원거리/주문 위력에 -2 페널티를 부여해 가벼운 직업에게 무조건 상위 호환이 되지 않는다', () => {
    const ranger = createNewRun('heavy-pen', content, 1, 'crypt_relic', 'ranger');
    const plate = createBaseItemInstance(content.items.get('plate_armor')!, 'plate-1');
    const beforeRanged = effectiveRangedPower(ranger.player);
    const beforeSpell = effectiveSpellPower(ranger.player);

    const cmp = compareEquipment(plate, ranger.player.equippedArmor);
    expect(cmp.rangedPowerDiff).toBeLessThan(0);
    expect(cmp.spellPowerDiff).toBeLessThan(0);
    expect(cmp.specialNotes.some((n) => n.includes('중갑 페널티'))).toBe(true);

    const withPlate: GameState = {
      ...ranger,
      player: { ...ranger.player, equippedArmor: plate },
    };
    expect(effectiveRangedPower(withPlate.player)).toBe(beforeRanged - 2);
    expect(effectiveSpellPower(withPlate.player)).toBe(beforeSpell - 2);
  });

  it('독살자의 급소 기습(shadow_ambush)은 중독된 적에게 추가 피해를 입힌다', () => {
    const base = createNewRun('rogue-syn', content, 1, 'crypt_relic', 'rogue');
    const floor = getCurrentFloorState(base);
    const enemy = { ...floor.enemies[0]!, hp: 50, maxHp: 50, defense: 0 };
    const adjPos = { x: enemy.pos.x - 1, y: enemy.pos.y };

    const normalState: GameState = {
      ...base,
      player: { ...base.player, pos: adjPos },
      floors: [{ ...floor, enemies: [enemy] }],
    };
    const poisonedState: GameState = {
      ...normalState,
      floors: [
        {
          ...floor,
          enemies: [{ ...enemy, statuses: [{ statusId: 'poisoned', remainingTurns: 3 }] }],
        },
      ],
    };

    const rNormal = stepGame(
      normalState,
      { type: 'use_skill', skillId: 'shadow_ambush', target: enemy.pos },
      content,
    );
    const rPoison = stepGame(
      poisonedState,
      { type: 'use_skill', skillId: 'shadow_ambush', target: enemy.pos },
      content,
    );
    expect(rNormal.ok && rPoison.ok).toBe(true);
    if (!rNormal.ok || !rPoison.ok) return;

    const dmgNormal = rNormal.events.find((e) => e.type === 'attacked')?.damage ?? 0;
    const dmgPoison = rPoison.events.find((e) => e.type === 'attacked')?.damage ?? 0;
    expect(dmgPoison).toBeGreaterThan(dmgNormal);
  });

  it('모든 구역 보스 보상에는 근접/활/지팡이 3아키타입 선택지가 모두 포함된다', () => {
    const bosses = ['crypt_guardian', 'fungal_queen', 'abyss_overlord'];
    for (const bossId of bosses) {
      const def = content.enemies.get(bossId);
      expect(def?.bossRewardIds?.length).toBe(3);
      const types = new Set(
        (def?.bossRewardIds ?? []).map((id) => content.items.get(id)?.weaponType),
      );
      expect(types.has('bow')).toBe(true);
      expect(types.has('staff')).toBe(true);
      expect(types.has('melee') || types.has('dagger')).toBe(true);
    }
  });

  it('무기 접두사 필터링(weaponTypes)과 상점의 3아키타입 공급이 동작한다', () => {
    const bowDef = content.items.get('hunting_bow')!;
    let rng = createRng('affix-filter');
    for (let i = 0; i < 30; i += 1) {
      const res = rollEquipmentInstance(rng, content, bowDef, 5, `bow-${i}`, 'rare');
      rng = res.nextRng;
      expect(res.item.affixIds).not.toContain('archmage_prefix');
      expect(res.item.affixIds).not.toContain('titan_prefix');
    }

    const run = createNewRun('shop-supply', content, 3, 'crypt_relic', 'ranger');
    const floor2 = run.floors[1]!;
    expect(floor2.shop).toBeDefined();
    const weaponTypes = new Set(
      floor2.shop?.stock
        .filter((s) => s.item.kind === 'weapon')
        .map((s) => s.item.weaponType),
    );
    expect(weaponTypes.has('bow')).toBe(true);
    expect(weaponTypes.has('staff')).toBe(true);
    expect(weaponTypes.has('melee') || weaponTypes.has('dagger')).toBe(true);
  });

  it('신규 사냥꾼(ranger)도 헤드리스 플레이테스트 정책으로 정상 실행된다', () => {
    const metric = simulateRun('ranger-smoke-1', 'ranger', 'aggressive', 80, 'crypt_relic');
    expect(metric.classId).toBe('ranger');
    expect(metric.turns).toBeGreaterThan(0);
  });
});
