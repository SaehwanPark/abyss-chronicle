import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createBaseItemInstance,
  selectMajorRewardCandidates,
} from '../src/engine/loot.ts';
import { previewEquipmentChange } from '../src/engine/equipmentPreview.ts';
import { createRng } from '../src/engine/rng.ts';
import { createNewRun } from '../src/engine/step.ts';
import type { ContentItemDefinition } from '../src/content/schema.ts';

const content = getNodeContentPack();

const campaignBossIds = [
  'ga_mine_guardian',
  'ga_caravan_raider_chief',
  'ga_vault_keeper',
  'ga_royal_sentinel',
  'ga_treasure_king',
  'fk_mine_overseer',
  'fk_tomb_warden',
  'fk_gate_champion',
  'fk_cathedral_archon',
  'fk_garden_warden',
  'fk_fallen_king',
  'sc_lord_bone',
  'sc_lord_steel',
  'sc_lord_storm',
  'sc_lord_viper',
  'sc_lord_flame',
  'sc_lord_wraith',
  'sc_lord_gold',
  'sc_demon_king',
] as const;

const campaignEncounterIds = [
  'ga_lucky_vault',
  'ga_twin_chest',
  'ga_greed_altar',
  'ga_cursed_royal_treasure',
  'fk_kings_hound',
  'fk_abandoned_armory',
  'fk_sunken_altar',
  'fk_secret_vault_chest',
] as const;

function isClassPreferred(def: ContentItemDefinition, classId: string): boolean {
  if (def.kind === 'weapon') {
    if (classId === 'ranger') return def.weaponType === 'bow';
    if (classId === 'pyromancer') return def.weaponType === 'staff';
    if (classId === 'rogue') {
      return def.weaponType === 'dagger' || def.weaponType === 'bow';
    }
    return def.weaponType === 'melee' || def.weaponType === 'dagger';
  }
  if (def.kind === 'armor') {
    if (classId === 'pyromancer') {
      return def.armorWeight === 'robe' || def.armorWeight === 'light';
    }
    if (classId === 'ranger' || classId === 'rogue') {
      return def.armorWeight !== 'heavy';
    }
    return true;
  }
  return false;
}

describe('캠페인별 주요 보상 저작 계약', () => {
  it('세 독립 캠페인의 보스와 장비 조우는 희귀도·최소 단계를 명시한다', () => {
    for (const enemyId of campaignBossIds) {
      const enemy = content.enemies.get(enemyId);
      expect(enemy?.majorRewardOptions, enemyId).toBeDefined();
      expect(enemy?.bossRewardIds, enemyId).toBeUndefined();
    }

    for (const encounterId of campaignEncounterIds) {
      const encounter = content.encounters.get(encounterId);
      const rewardChoice = encounter?.choices.find(
        (choice) => choice.majorRewardOptions || choice.rewardPoolIds,
      );
      expect(rewardChoice?.majorRewardOptions, encounterId).toBeDefined();
      expect(rewardChoice?.rewardPoolIds, encounterId).toBeUndefined();
    }
  });

  it('각 주요 공급 단계에서 다섯 직업 모두 선호 후보와 세 가지 선택지를 받는다', () => {
    const stages = new Map<string, number>([
      ['ga_mine_guardian', 4],
      ['ga_caravan_raider_chief', 8],
      ['ga_vault_keeper', 12],
      ['ga_royal_sentinel', 16],
      ['ga_treasure_king', 20],
      ['fk_mine_overseer', 4],
      ['fk_tomb_warden', 4],
      ['fk_gate_champion', 9],
      ['fk_cathedral_archon', 11],
      ['fk_garden_warden', 11],
      ['fk_fallen_king', 14],
      ['sc_lord_bone', 1],
      ['sc_lord_steel', 1],
      ['sc_lord_storm', 1],
      ['sc_lord_viper', 1],
      ['sc_lord_flame', 1],
      ['sc_lord_wraith', 1],
      ['sc_lord_gold', 1],
      ['sc_demon_king', 10],
    ]);

    for (const enemyId of campaignBossIds) {
      const enemy = content.enemies.get(enemyId);
      const options = enemy?.majorRewardOptions ?? [];
      const stage = stages.get(enemyId) ?? 1;
      for (const classId of [
        'warrior',
        'ranger',
        'pyromancer',
        'rogue',
        'paladin',
      ]) {
        const player = createNewRun(
          `campaign-reward-${enemyId}-${classId}`,
          content,
          undefined,
          'deep_campaign',
          classId,
        ).player;
        const selected = selectMajorRewardCandidates({
          rng: createRng(`campaign-reward-${enemyId}-${classId}`),
          content,
          majorRewardOptions: options,
          progressionStage: stage,
          count: 3,
          classId,
          idPrefix: `campaign-reward-${enemyId}-${classId}`,
          player,
          rewardHistory: { acquired: [], presentedSignatures: [], declinedSignatures: [] },
          source: 'boss',
        });

        expect(selected.choices, `${enemyId}/${classId}`).toHaveLength(3);
        const firstDefinition = content.items.get(selected.choices[0]!.defId);
        expect(firstDefinition && isClassPreferred(firstDefinition, classId)).toBe(true);
        expect(new Set(selected.choices.map((item) => item.defId)).size).toBe(3);
      }
    }
  });

  it('서로 다른 캠페인의 폭풍 활은 각기 다른 전술 역할을 갖고 프리뷰에 드러난다', () => {
    const gaStormBow = content.items.get('ga_storm_longbow');
    const fkSilverBow = content.items.get('fk_silver_longbow');
    const scStormBow = content.items.get('sc_storm_bow');

    expect(gaStormBow?.shootPierceCount).toBe(1);
    expect(fkSilverBow?.range).toBe(7);
    expect(fkSilverBow?.shootPierceCount).toBeUndefined();
    expect(scStormBow).toMatchObject({
      onHitStatusId: 'stunned',
      onHitStatusDuration: 1,
    });

    const player = createNewRun(
      'campaign-reward-bow-preview',
      content,
      undefined,
      'golden_abyss',
      'ranger',
    ).player;
    const preview = previewEquipmentChange(
      player,
      createBaseItemInstance(scStormBow!, 'campaign-reward-sc-storm-bow'),
      content,
    );
    expect(preview.after.shootRange).toBe(6);
    expect(preview.after.effects).toContainEqual(
      expect.objectContaining({
        key: 'weapon.onHitStatus',
        value: expect.stringContaining('기절'),
      }),
    );
  });
});
