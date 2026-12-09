import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { buildContentPack } from '../src/content/schema.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';

function loadBaseRaw() {
  const here = dirname(fileURLToPath(import.meta.url));
  const baseDir = resolve(here, '../content/base');
  return {
    statusesYaml: readFileSync(resolve(baseDir, 'statuses.yaml'), 'utf8'),
    skillsYaml: readFileSync(resolve(baseDir, 'skills.yaml'), 'utf8'),
    enemiesYaml: readFileSync(resolve(baseDir, 'enemies.yaml'), 'utf8'),
    itemsYaml: readFileSync(resolve(baseDir, 'items.yaml'), 'utf8'),
    scenariosYaml: readFileSync(resolve(baseDir, 'scenarios.yaml'), 'utf8'),
    classesYaml: readFileSync(resolve(baseDir, 'classes.yaml'), 'utf8'),
  };
}

describe('major reward history and selection', () => {
  it('starts a run with an empty, explicit reward history', () => {
    const run = createNewRun('major-reward-history-seed', buildContentPack(loadBaseRaw()));

    expect('rewardHistory' in run).toBe(true);
    expect(Reflect.get(run, 'rewardHistory')).toEqual({
      acquired: [],
      declinedSignatures: [],
    });
  });

  it('selects a class-appropriate boss reward from the full configured pool', () => {
    const raw = loadBaseRaw();
    const enemyDoc = parse(raw.enemiesYaml) as {
      version: number;
      enemies: Array<Record<string, unknown>>;
    };
    const enemies = enemyDoc.enemies.map((enemy) =>
      enemy.id === 'abyss_warden'
        ? {
            ...enemy,
            bossRewardIds: [
              'iron_sword',
              'chain_mail',
              'apprentice_staff',
              'hunting_bow',
            ],
          }
        : enemy,
    );
    const content = buildContentPack({
      ...raw,
      enemiesYaml: stringify({ ...enemyDoc, enemies }),
    });
    const base = createNewRun(
      'major-reward-boss-pool-seed',
      content,
      undefined,
      'crypt_relic',
      'ranger',
    );
    const floor = base.floors[0]!;
    const boss = {
      ...floor.enemies[0]!,
      id: 'major-reward-boss',
      kind: 'abyss_warden',
      name: '보상 후보 검증 보스',
      pos: { x: base.player.pos.x + 1, y: base.player.pos.y },
      hp: 1,
      maxHp: 1,
      defense: 0,
      isBoss: true,
    };
    const state = {
      ...base,
      floors: [
        {
          ...floor,
          map: {
            ...floor.map,
            tiles: floor.map.tiles.map((row, y) =>
              row.map((tile, x) =>
                y === base.player.pos.y && x === base.player.pos.x + 1
                  ? 'floor'
                  : tile,
              ),
            ),
          },
          enemies: [boss],
        },
        ...base.floors.slice(1),
      ],
    };

    const defeated = stepGame(state, { type: 'move', dir: 'e' }, content);

    expect(defeated.ok).toBe(true);
    if (!defeated.ok) return;
    expect(defeated.state.pendingBossReward?.choices).toHaveLength(3);
    expect(
      defeated.state.pendingBossReward?.choices.some((item) => item.defId === 'hunting_bow'),
    ).toBe(true);
  });
});
