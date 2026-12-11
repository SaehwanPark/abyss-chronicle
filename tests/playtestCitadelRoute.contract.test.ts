import { describe, expect, it } from 'vitest';
import { simulateRun } from '../tools/playtest.ts';

describe('헤드리스 잊힌 왕국 분기', () => {
  it('수몰 사원에서 복귀한 뒤 같은 입구로 반복해서 들어가지 않는다', () => {
    const run = simulateRun(
      'forgotten_kingdom-issue136-search-3',
      'warrior',
      'aggressive',
      1600,
      'forgotten_kingdom',
      undefined,
      { firstRouteNodeId: 'fk_mine_1' },
    );
    expect(run.visitedNodeIds.slice(3, 6)).toEqual([
      'fk_lake',
      'fk_sunken_temple',
      'fk_royal_gate',
    ]);
  });

  it.each(['fk_mine_1', 'fk_crypt_1'])('같은 시드에서 지정한 첫 분기 %s를 따른다', (firstRouteNodeId) => {
    const run = simulateRun(
      'forgotten_kingdom-qa-p-eval-1',
      'warrior',
      'defensive',
      220,
      'forgotten_kingdom',
      undefined,
      { firstRouteNodeId },
    );

    expect(run.visitedNodeIds[1]).toBe(firstRouteNodeId);
  });
});

describe('헤드리스 일곱 성채 경로', () => {
  it('인장 넷을 모은 뒤 외성에서 거점으로 즉시 돌아가지 않고 옥좌를 탐색한다', () => {
    const run = simulateRun(
      'seven_citadels-issue136-search-1',
      'warrior',
      'defensive',
      1300,
      'seven_citadels',
    );

    expect(run.collectedSealCount).toBeGreaterThanOrEqual(4);
    expect(run.visitedNodeIds.slice(-2)).toEqual(['sc_demon_gate', 'sc_demon_throne']);
  });
});
