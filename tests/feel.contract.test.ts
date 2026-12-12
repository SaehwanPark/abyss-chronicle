import { expect, it } from 'vitest';
import { pose, strikeAt } from '../src/adventure/feel.ts';
import { advanceExperimentalClock, createExperimentalClock, observeExperimentalClock, submitClockIntent } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { EnemyDefinitionSchema, ItemDefinitionSchema } from '../src/content/schema.ts';

const pack = getNodeContentPack();

it.each([
  ['warrior', 200, 600], ['rogue', 130, 400], ['paladin', 360, 900],
] as const)('%s 장비의 준비/회복은 연출 강도와 무관하다', (hero, windup, total) => {
  const initial = createExperimentalClock(createNewRun('crypt-370', pack, undefined, 'deep_gauntlet', hero));
  const ready = advanceExperimentalClock(initial, 2600, pack);
  if (!ready.ok) throw new Error(ready.reason);
  const before = observeExperimentalClock(ready.state, pack);
  const victim = before.meleeTargets[0];
  if (!victim) throw new Error('인접한 대상 필요');
  const attack = submitClockIntent(ready.state, { kind: 'melee', targetId: victim }, pack);
  if (!attack.ok) throw new Error(attack.reason);
  const prepared = observeExperimentalClock(attack.state, pack);
  const cue = strikeAt(before, prepared);
  expect(cue).toMatchObject({ start: 2600, impactAt: 2600 + windup, ready: 2600 + total });
  const at = 2600 + windup;
  const result = advanceExperimentalClock(attack.state, at, pack);
  if (!result.ok) throw new Error(result.reason);
  const after = observeExperimentalClock(result.state, pack);
  const hit = strikeAt(prepared, after, cue);
  if (!hit) throw new Error('공격 연출 누락');
  expect(hit.hits.map(enemy => enemy.id)).toEqual([victim]);
  const full = { level: 1, off: [] };
  const contact = pose(hit, at, full);
  expect(pose(hit, at, { level: 1, off: ['recoil'] })).toMatchObject({ swing: contact.swing, kick: 0 });
  expect(contact.count).toBeGreaterThan(0);
  expect(pose(hit, at + 20, full).swing).toBe(contact.swing);
  expect(pose(hit, at + 20, { level: 1, off: ['stop'] }).swing).toBeLessThan(contact.swing);
  expect(pose({ ...hit, hits: [] }, at, full)).toMatchObject({ count: 0, shake: 0, flinch: 0, kick: 0 });
  const many = pose({ ...hit, hits: Array(8).fill(hit.hits[0]) }, at, { level: 2.5, off: [] });
  expect(many.count).toBeLessThanOrEqual(32);
  expect(many.shake).toBeLessThanOrEqual(0.021);
  expect(advanceExperimentalClock(attack.state, at, pack)).toEqual(result);
});

it('콘텐츠 경계에서 잘못된 재질과 무기 시간 분류를 거부한다', () => {
  expect(EnemyDefinitionSchema.safeParse({ ...pack.enemies.get('skeleton'), material: 'unknown' }).success).toBe(false);
  expect(ItemDefinitionSchema.safeParse({ ...pack.items.get('iron_mace'), meleeStyle: 'unknown' }).success).toBe(false);
});
