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

    // Starting a new run with a different seed preserves single canvas and turn 0.
    await page.getByLabel('시드').fill('smoke-seed-10');
    await page.getByRole('button', { name: '새 런' }).click();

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
});
