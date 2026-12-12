import { expect, test } from '@playwright/test';

test('모험 시계 정지 및 시점 기준 이동과 안전 정지', async ({ page }) => {
  await page.goto('/?mode=adventure');
  const map = page.getByRole('img');
  await expect(map).toHaveAccessibleName('지도 20, 8 · 북서쪽');
  await page.keyboard.press('w');
  await expect(page.locator('header')).toContainText('0.0 s');
  await page.getByText('탐험 시작').click();
  await page.getByText('W 전진').click();
  await expect(map).toHaveAccessibleName('지도 19, 7 · 북서쪽');
  await page.keyboard.press('ArrowRight');
  await expect(map).toHaveAccessibleName('지도 19, 7 · 북쪽');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.getByText('포커스 이탈')).toBeVisible();
  await page.keyboard.press('w');
  await expect(map).toHaveAccessibleName('지도 19, 7 · 북쪽');
  await page.getByText('탐험 계속').click();
  await page.keyboard.press('w');
  await expect(map).toHaveAccessibleName('지도 19, 6 · 북쪽');
});

test('travel-1 키 입력으로 첫 층 이동 후 긴 지연은 자동 정지', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?mode=adventure');
  await page.getByText('탐험 시작').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.keyboard.press('p');
  const sequence = 'nw n ne n ne e ne se se se s s s s s s s sw w sw sw w w w melee melee nw nw w w sw sw nw w w nw n n nw nw n ne ne';
  const directions = 'n ne e se s sw w nw'.split(' ');
  let heading = 7;
  for (const action of sequence.split(' ')) {
    if (action === 'melee') {
      await page.keyboard.press('f');
      await page.clock.fastForward(300);
    } else {
      const next = directions.indexOf(action);
      const turns = (next - heading + 12) % 8 - 4;
      for (let i = 0; i < Math.abs(turns); i++) await page.keyboard.press(turns > 0 ? 'ArrowRight' : 'ArrowLeft');
      heading = next;
      await page.keyboard.press('w');
    }
    await page.clock.fastForward(300);
  }
  await expect(page.getByText('E 계단 이용')).toBeVisible();
  await page.keyboard.press('e');
  await page.clock.fastForward(150);
  await expect(page.locator('header')).toContainText('2층');
  await page.clock.fastForward(800);
  await expect(page.getByText('시간 지연 감지')).toBeVisible();
});

test('클래식에서는 모험 번들을 요청하지 않는다', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  await page.goto('/');
  await expect(page.locator('canvas').first()).toBeVisible();
  expect(requests.filter(url => url.includes('/assets/Adventure-'))).toEqual([]);
});

for (const hero of ['ranger', 'pyromancer']) {
  test(`crypt-1728 ${hero} 시점과 준비·효과·회복`, async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?mode=adventure&hero=' + hero);
    await page.getByText('탐험 시작').waitFor();
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.keyboard.press('p');
    await expect(page.locator('.aim')).toContainText('고블린 궁수');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.aim')).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press(hero === 'ranger' ? 't' : '1');
    await page.clock.fastForward(280);
    await expect(page.locator('.aim')).toHaveText('준비 중');
    await page.clock.fastForward(20);
    await expect(page.locator('.aim')).toHaveText('회복 중');
    await expect(page.locator('footer p')).toContainText('피해');
    if (hero === 'pyromancer') await expect(page.locator('aside')).toContainText('MP 15');
  });
}
