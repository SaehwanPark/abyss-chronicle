import { expect, test } from '@playwright/test';

test.describe('Browser first-frame & renderer lifecycle (#10)', () => {
  test('renders turn 0 map and player without any input or duplicate canvas', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    await page.goto('/');

    const viewport = page.locator('.dungeon-viewport-frame');
    await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
      timeout: 15_000,
    });
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    const actorCount = Number(await viewport.getAttribute('data-actor-count'));
    expect(actorCount).toBeGreaterThanOrEqual(1);

    const canvases = page.locator('.dungeon-canvas-host canvas');
    await expect(canvases).toHaveCount(1);

    const canvas = canvases.first();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(100);
    expect(box!.height).toBeGreaterThan(100);

    // Verify compositor output is non-empty (not a solid black frame).
    const pngBuffer = await canvas.screenshot();
    expect(pngBuffer.byteLength).toBeGreaterThan(2500);

    // Starting a new run via Menu (M) preserves single canvas and turn 0.
    await page.keyboard.press('KeyM');
    await page.getByLabel('시드').fill('smoke-seed-10');
    await page.getByRole('button', { name: '새 런 시작' }).click();

    await expect(viewport).toHaveAttribute('data-renderer-status', 'ready');
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
    await expect(canvases).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test('turn-by-turn auto-explore and instant mode complete without deadlock or errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    await page.goto('/');
    const viewport = page.locator('.dungeon-viewport-frame');
    await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
      timeout: 15_000,
    });
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    // Switch to instant mode and run auto-explore (O) -> advances turns without deadlock
    await page.getByRole('button', { name: '끄기' }).click();
    await page.keyboard.press('KeyO');

    await expect(async () => {
      const turn = Number(await viewport.getAttribute('data-rendered-turn'));
      expect(turn).toBeGreaterThanOrEqual(0);
      const statusText = await page.locator('.status-banner').textContent();
      expect(statusText).toBeTruthy();
    }).toPass({ timeout: 5_000 });

    // Switch back to normal mode and perform a single wait/step
    await page.getByRole('button', { name: '보통' }).click();
    const turnBeforeWait = Number(
      await viewport.getAttribute('data-rendered-turn'),
    );
    await page.keyboard.press('Period');
    await expect(viewport).toHaveAttribute(
      'data-rendered-turn',
      String(turnBeforeWait + 1),
    );

    expect(errors).toEqual([]);
  });

  test('keyboard targeting, help modal, and Escape cancel consume 0 turns (#23)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    await page.goto('/');
    const viewport = page.locator('.dungeon-viewport-frame');
    await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
      timeout: 15_000,
    });
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    // Enter targeting mode for skill 1 (shield_bash)
    await page.keyboard.press('Digit1');
    await expect(page.locator('.status-banner')).toContainText('사거리');

    // Arrow keys, Tab, and invalid Enter in target mode must consume 0 turns
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    // Open help from target mode with ?, verify context-specific title, Esc returns to target mode
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('#help-modal-title')).toContainText('타겟팅 모드');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    // Esc cancels targeting mode with 0 turns
    await page.keyboard.press('Escape');
    await expect(page.locator('.status-banner')).toContainText('취소했습니다');
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    expect(errors).toEqual([]);
  });

  test('examine (x), level map (Shift+X), and viewport have 0 turns and 0 horizontal overflow (#24)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    const viewport = page.locator('.dungeon-viewport-frame');
    await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
      timeout: 15_000,
    });
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    // No horizontal page scrollbar
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflowX).toBe(false);

    // x enters examine mode, arrow keys move cursor with 0 turns, Esc exits
    await page.keyboard.press('KeyX');
    await expect(page.locator('.status-banner')).toContainText('관찰');
    await page.keyboard.press('ArrowRight');
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
    await page.keyboard.press('Escape');
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    // Shift+X opens level map modal, Esc closes with 0 turns
    await page.keyboard.press('Shift+KeyX');
    await expect(page.locator('#level-map-title')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#level-map-title')).toHaveCount(0);
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    expect(errors).toEqual([]);
  });

  test('inventory (I), character (V), and menu (M) modals open/navigate/close with 0 turns (#25)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    await page.goto('/');
    const viewport = page.locator('.dungeon-viewport-frame');
    await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
      timeout: 15_000,
    });
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    // I opens inventory, Esc closes with 0 turns
    await page.keyboard.press('KeyI');
    await expect(page.locator('#inventory-modal-title')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#inventory-modal-title')).toHaveCount(0);
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    // V opens character details, Esc closes with 0 turns
    await page.keyboard.press('KeyV');
    await expect(page.locator('#character-modal-title')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#character-modal-title')).toHaveCount(0);
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    // M opens game menu, Esc closes with 0 turns
    await page.keyboard.press('KeyM');
    await expect(page.locator('#game-menu-title')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#game-menu-title')).toHaveCount(0);
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    expect(errors).toEqual([]);
  });

  test('surroundings summary renders and message history (P) opens/closes with 0 turns (#26)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    await page.goto('/');
    const viewport = page.locator('.dungeon-viewport-frame');
    await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
      timeout: 15_000,
    });
    await expect(page.locator('.surroundings-text')).toContainText('주변 시야:');

    await page.keyboard.press('KeyP');
    await expect(page.locator('#message-history-title')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#message-history-title')).toHaveCount(0);
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');

    expect(errors).toEqual([]);
  });
});
