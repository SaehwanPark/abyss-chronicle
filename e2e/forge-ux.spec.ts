import { expect, test, type Page } from '@playwright/test';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, serializeSave, type GameState } from '../src/engine/index.ts';

const content = getNodeContentPack();

function makeForgeUiSave(): string {
  const base = createNewRun('qa-gui-forge', content, undefined, 'golden_abyss', 'ranger');
  const floorIndex = base.floors.findIndex((floor) => floor.forge);
  const floor = base.floors[floorIndex];
  if (!floor?.forge) throw new Error('대장간이 있는 층이 없습니다.');

  const state: GameState = {
    ...base,
    currentFloor: floorIndex + 1,
    reforgeShards: 18,
    player: { ...base.player, pos: floor.forge.pos, inventory: [] },
    visible: Array.from({ length: floor.map.height }, () =>
      Array.from({ length: floor.map.width }, () => false),
    ),
    floors: base.floors.map((entry, index) =>
      index === floorIndex
        ? {
            ...entry,
            enemies: [],
            explored: entry.map.tiles.map((row) => row.map(() => true)),
          }
        : entry,
    ),
  };
  return serializeSave(state);
}

async function loadSavedRun(page: Page, savedRun: string): Promise<void> {
  await page.addInitScript((save) => {
    window.localStorage.setItem('gulmasil:save:v1', save);
  }, savedRun);
  await page.goto('/');
  const viewport = page.locator('.dungeon-viewport-frame');
  await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
    timeout: 15_000,
  });
  await page.keyboard.press('KeyM');
  await page.getByRole('button', { name: '저장 불러오기' }).click();
  await expect(page.locator('.status-banner')).toContainText('저장된 게임을 불러왔습니다');
  await page.getByRole('button', { name: '대장간 (F)' }).click();
}

test.describe('L5 대장간 시각·조작 계약', () => {
  test('대장간 패널은 1280×720에서 후보를 스크롤해 볼 수 있고 화면 밖으로 잘리지 않는다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await loadSavedRun(page, makeForgeUiSave());

    const dialog = page.getByRole('dialog', { name: /대장간/ });
    await expect(dialog).toContainText('재련 조각 18개');
    await expect(dialog.getByRole('button', { name: /제작,/ })).toHaveCount(9);

    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(720);
  });
});
