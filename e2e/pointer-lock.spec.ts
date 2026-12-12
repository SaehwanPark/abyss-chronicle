import { expect, test } from '@playwright/test';

// Chromium headless shell은 실제 잠금 요청을 WrongDocumentError로 거부한다.
test.use({ channel: 'chromium' });
test('실제 포인터 잠금을 풀면 명시적으로 재개할 때까지 정지한다', async ({ page }) => {
  await page.goto('/?mode=adventure');
  await page.getByText('탐험 시작').click();
  await page.locator('canvas').click();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.tagName)).toBe('CANVAS');
  await page.evaluate(() => document.exitPointerLock());
  await expect(page.getByText('마우스 잠금 해제')).toBeVisible();
});
