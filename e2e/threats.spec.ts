import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });
test('동작 감소에서도 네 정예 특성은 기호와 이름으로 구별한다', async ({ page }) => {
  await page.goto('/?mode=adventure&signals=elite');
  const labels = page.locator('.elites');
  for (const text of ['▲ 광폭', '✚ 재생', '● 맹독', '◇ 수호']) await expect(labels).toContainText(text);
});

test('동작 감소 상태의 업화 폭발과 포자 예고 중첩, 실제 페이즈와 재생 억제', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure&signals=queen');
  await page.getByText('탐험 시작').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  await page.clock.fastForward(400);
  await page.clock.fastForward(400);
  await expect(page.locator('.boss')).toContainText('2단계');
  await expect(page.locator('.warning')).toContainText('독성 포자 폭발 · 최단 1.2초');
  await page.keyboard.press('1');
  await expect(page.locator('.casting')).toContainText('25칸 · 보이는 적 3명');
  await page.keyboard.press('Tab');
  await expect(page.locator('.danger.covered')).toHaveCount(10);
  await page.keyboard.press('Enter');
  await page.clock.fastForward(300);
  await page.clock.fastForward(300);
  await expect(page.locator('.boss')).toContainText('재생 억제');
  await expect(page.locator('aside')).toContainText('MP 11');
});
