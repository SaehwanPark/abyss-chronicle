import { expect, test } from '@playwright/test';

test('이동 중 저장을 첫 화면에서 정지 복원하고 기존 클래식 데이터는 유지한다', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure');
  await page.getByText('탐험 시작').waitFor();
  await page.evaluate(() => {
    localStorage.setItem('gulmasil:save:v1', 'classic');
    localStorage.setItem('gulmasil:history:v1', 'previous');
  });
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  await page.keyboard.press('w');
  await page.clock.fastForward(40);
  await page.keyboard.press('p');
  await page.getByText('모험 저장', { exact: true }).click();
  await expect(page.getByText('모험 저장 완료')).toBeVisible();
  await page.clock.resume();
  await page.getByText('시작 화면').click();
  await page.getByText('모험 이어하기').click();
  await expect(page.getByText('저장된 모험 · 일시 정지')).toBeVisible();
  await page.clock.pauseAt(new Date('2026-01-01T01:01:00Z'));
  await expect(page.getByRole('img')).toHaveAccessibleName('지도 20, 8 · 북서쪽');
  await page.keyboard.press('p');
  await page.clock.fastForward(80);
  await expect(page.getByRole('img')).toHaveAccessibleName('지도 19, 7 · 북서쪽');
  expect(await page.evaluate(() => [localStorage.getItem('gulmasil:save:v1'), localStorage.getItem('gulmasil:history:v1')]))
    .toEqual(['classic', 'previous']);
});

test('읽을 수 없는 모험은 새 런을 만들거나 원본을 지우지 않는다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gulmasil:adventure:save:v1', 'broken'));
  await page.goto('/?mode=adventure&resume=1');
  await expect(page.getByRole('alert')).toContainText('읽을 수 없습니다');
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('gulmasil:adventure:save:v1'))).toBe('broken');
});
