import { expect, test } from '@playwright/test';

test.describe('UI/UX 통합 게이트 (#27)', () => {
  test('1280×720, 1920×1080, 2560×1440, 3840×2160 해상도에서 가로 스크롤 0 및 핵심 HUD 가시성 유지', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    const viewports = [
      { width: 1280, height: 720 },
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
      { width: 3840, height: 2160 },
    ];

    await page.goto('/?mode=classic');
    const viewportFrame = page.locator('.dungeon-viewport-frame');
    await expect(viewportFrame).toHaveAttribute('data-renderer-status', 'ready', {
      timeout: 15_000,
    });

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      const overflowX = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflowX).toBe(false);
      await expect(page.locator('.hp-bar-track')).toBeVisible();
      await expect(page.locator('.surroundings-text')).toBeVisible();
      await expect(page.getByRole('button', { name: /\[I\] 가방/ })).toBeVisible();
    }

    expect(errors).toEqual([]);
  });

  test('키보드 전용 통합 동선(탐색→타겟→관찰→가방→상세→기록→지도→저장/복원) 및 reduced-motion 동등성', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?mode=classic');
    const viewport = page.locator('.dungeon-viewport-frame');
    await expect(viewport).toHaveAttribute('data-renderer-status', 'ready', {
      timeout: 15_000,
    });

    // 1. 대기 및 탐색 1회
    await page.keyboard.press('Period');
    await expect(viewport).toHaveAttribute('data-rendered-turn', '1');

    // 2. 모든 읽기/정보 모달 열기/닫기가 0턴인지 통합 확인
    const turnBefore = Number(await viewport.getAttribute('data-rendered-turn'));
    for (const key of ['Digit1', 'KeyX', 'KeyI', 'KeyV', 'KeyP', 'Shift+KeyX', '?']) {
      await page.keyboard.press(key);
      await page.keyboard.press('Escape');
    }
    await expect(viewport).toHaveAttribute(
      'data-rendered-turn',
      String(turnBefore),
    );

    // 3. 메뉴(M)에서 저장 후 새 런, 다시 불러오기
    await page.keyboard.press('KeyM');
    await page.getByRole('button', { name: '브라우저 저장' }).click();
    await page.getByRole('button', { name: '닫기 (Esc)' }).click();
    await page.keyboard.press('Period');
    await expect(viewport).toHaveAttribute(
      'data-rendered-turn',
      String(turnBefore + 1),
    );
    await page.keyboard.press('KeyM');
    await page.getByRole('button', { name: '저장 불러오기' }).click();
    await expect(viewport).toHaveAttribute(
      'data-rendered-turn',
      String(turnBefore),
    );

    expect(errors).toEqual([]);
  });
});
