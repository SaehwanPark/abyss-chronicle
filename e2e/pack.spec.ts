import { expect, test } from '@playwright/test';

test('모험 가방에서 정지하고 물약을 예약해 재개 후 한 번만 사용한다', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure');
  await expect(page.getByText('탐험 시작')).toBeVisible();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('i');
  const pack = page.getByRole('dialog', { name: '가방과 성장' });
  await expect(pack).toContainText('치유 물약');
  await page.keyboard.press('p');
  await page.clock.fastForward(1000);
  await expect(page.locator('header')).toContainText('0.0 s');
  await pack.getByText('사용 예약').click();
  await expect(pack).toBeHidden();
  await expect(page.getByText(/한 행동 예약됨/)).toBeVisible();
  await page.keyboard.press('p');
  await page.clock.fastForward(200);
  await page.getByText('I 가방·기술').click();
  await expect(pack).toContainText('가방 0/');
  await page.keyboard.press('Escape');
  await expect(page.getByText('탐험 계속')).toBeFocused();
});
