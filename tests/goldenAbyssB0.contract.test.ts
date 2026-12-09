import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';
import {
  getGoldenAbyssB0ContentPack,
  GOLDEN_ABYSS_B0_SCENARIO_ID,
} from './fixtures/goldenAbyssB0.ts';

describe('황금의 심연 B0 대표 4층 구역 계약 (#78)', () => {
  const pack = getGoldenAbyssB0ContentPack();

  it('현재 코어만으로 4층 구역·1층 무상 보상·2층 상점·3층 선택 위험·4층 보스 관문이 결정론적으로 생성된다', () => {
    const s1 = createNewRun(
      'b0-seed-1',
      pack,
      undefined,
      GOLDEN_ABYSS_B0_SCENARIO_ID,
      'warrior',
    );
    const s2 = createNewRun(
      'b0-seed-1',
      pack,
      undefined,
      GOLDEN_ABYSS_B0_SCENARIO_ID,
      'warrior',
    );

    expect(s1.floors).toHaveLength(4);
    expect(s1.floors[0]?.encounters.some((e) => e.defId === 'b0_lucky_vault')).toBe(
      true,
    );
    expect(s1.floors[1]?.shop).toBeDefined();
    expect(s1.floors[1]?.encounters.some((e) => e.defId === 'captive_alchemist')).toBe(
      true,
    );
    expect(s1.floors[2]?.encounters.some((e) => e.defId === 'b0_greed_cache')).toBe(
      true,
    );
    expect(
      s1.floors[3]?.enemies.some((e) => e.isBoss && e.kind === 'crypt_guardian'),
    ).toBe(true);
    expect(s1.floors[3]?.gateBossId).toBeDefined();
    expect(
      s1.floors[3]?.map.tiles.some((row) => row.includes('stairs_exit')),
    ).toBe(true);

    // 시드 결정론 검증
    expect(s1.floors[0]?.map.stairsDownPos).toEqual(s2.floors[0]?.map.stairsDownPos);
    expect(s1.floors[1]?.shop?.pos).toEqual(s2.floors[1]?.shop?.pos);
  });

  it('1층 행운의 금고는 0 비용으로 장비와 물약을 지급하고, 3층 탐욕의 봉인 궤짝은 거부 시 우회 가능하다', () => {
    const initialState = createNewRun(
      'b0-seed-2',
      pack,
      undefined,
      GOLDEN_ABYSS_B0_SCENARIO_ID,
      'warrior',
    );

    const f1 = initialState.floors[0]!;
    const vault = f1.encounters.find((e) => e.defId === 'b0_lucky_vault')!;
    // 플레이어를 금고 위치로 이동한 상태 시뮬레이션 (엔진 조우 계약 확인)
    const atVault = {
      ...initialState,
      player: { ...initialState.player, pos: { ...vault.pos } },
    };
    const claimed = stepGame(
      atVault,
      { type: 'interact', choiceId: 'claim_vault' },
      pack,
    );
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) throw new Error(claimed.message);
    expect(claimed.state.player.inventory.some((i) => i.defId === 'iron_sword')).toBe(
      true,
    );
    expect(
      claimed.state.player.inventory.some((i) => i.defId === 'healing_potion'),
    ).toBe(true);
    expect(claimed.state.player.xp).toBe(15);

    // 3층 탐욕의 봉인 궤짝 거부 시 0 비용, 상태 이상 없음, 재진입 불가
    const f3 = claimed.state.floors[2]!;
    const greed = f3.encounters.find((e) => e.defId === 'b0_greed_cache')!;
    const atGreed = {
      ...claimed.state,
      currentFloor: 3,
      player: { ...claimed.state.player, pos: { ...greed.pos } },
    };
    const skipped = stepGame(
      atGreed,
      { type: 'interact', choiceId: 'ignore' },
      pack,
    );
    expect(skipped.ok).toBe(true);
    if (!skipped.ok) throw new Error(skipped.message);
    expect(
      skipped.state.player.inventory.some((i) => i.defId === 'steel_spear'),
    ).toBe(false);
    expect(skipped.state.player.xp).toBe(15);
    expect(
      skipped.state.floors[2]?.encounters.find((e) => e.defId === 'b0_greed_cache')
        ?.resolved,
    ).toBe(true);
  });

  it('5개 직업 모두 golden_abyss_b0에서 정상 시작 및 관찰이 가능하다', () => {
    for (const classId of ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin']) {
      const session = new GameSession(
        `b0-${classId}`,
        pack,
        undefined,
        GOLDEN_ABYSS_B0_SCENARIO_ID,
        classId,
      );
      const obs = session.observe();
      expect(obs.status).toBe('playing');
      expect(obs.totalFloors).toBe(4);
      expect(obs.zoneName).toBe('황금 광산 (B0)');
    }
  });
});
