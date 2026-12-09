import { expect, test, type Page } from '@playwright/test';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createBaseItemInstance,
  createNewRun,
  serializeSave,
  type EquipmentItemInstance,
  type GameState,
  type ItemInstance,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

function makeEquipmentUiSave(options: {
  readonly hasShop?: boolean;
  readonly hasReward?: boolean;
  readonly inventorySize?: number;
  readonly unlimitedInventory?: boolean;
} = {}): string {
  const base = createNewRun('l1-browser-equipment', content, undefined, 'crypt_relic', 'warrior');
  const potion = {
    ...createBaseItemInstance(content.items.get('healing_potion')!, 'owned-potion'),
    kind: 'consumable',
    manaAmount: 3,
    cleansesStatuses: true,
    description: 'HP 회복, MP 회복, 상태 이상 해제.',
  } satisfies ItemInstance;
  const manaPotion = {
    ...createBaseItemInstance(content.items.get('mana_potion')!, 'owned-mana-potion'),
    kind: 'consumable',
  } satisfies ItemInstance;
  const armor = {
    ...createBaseItemInstance(content.items.get('leather_armor')!, 'owned-armor'),
    kind: 'armor',
    defenseBonus: 2,
  } satisfies EquipmentItemInstance;
  const bow = {
    ...createBaseItemInstance(content.items.get('hunting_bow')!, 'owned-bow'),
    kind: 'weapon',
    range: 7,
    onHitStatusId: 'poisoned',
    onHitStatusChance: 0.5,
    onHitStatusDuration: 3,
    shootPierceCount: 1,
    aoeRadiusBonus: 1,
  } satisfies EquipmentItemInstance;
  const templates: readonly ItemInstance[] = [armor, potion, bow, manaPotion];
  const targetInventorySize = options.inventorySize ?? 4;
  const inventory = Array.from({ length: targetInventorySize }, (_, index) => {
    const template = templates[index % templates.length]!;
    return {
      ...template,
      id: index < templates.length ? template.id : `owned-extra-${index + 1}`,
    };
  });

  const floorIndex = base.currentFloor - 1;
  const floor = base.floors[floorIndex]!;
  const playerPos = base.player.pos;
  const shopPotion = {
    ...potion,
    id: 'shop-potion',
    name: '상점의 회복 물약',
  };
  const shopBow = {
    ...bow,
    id: 'shop-bow',
    name: '상점의 사냥용 활',
  };
  const shop = options.hasShop
    ? {
        id: 'l1-test-shop',
        name: '시험 상점',
        pos: playerPos,
        stock: [
          { item: shopPotion, price: 20, sold: false },
          { item: shopBow, price: 120, sold: false },
        ],
      }
    : undefined;
  const updatedFloor = {
    ...floor,
    enemies: [],
    shop,
    explored: floor.explored.map((row, y) =>
      row.map((wasExplored, x) =>
        x === playerPos.x && y === playerPos.y ? true : wasExplored,
      ),
    ),
  };
  const rewardChoice = createBaseItemInstance(
    content.items.get('queen_venom_fang')!,
    'reward-venom-fang',
  );
  const state: GameState = {
    ...base,
    player: {
      ...base.player,
      gold: 500,
      inventory,
    },
    floors: base.floors.map((entry, index) =>
      index === floorIndex ? updatedFloor : entry,
    ),
    pendingBossReward: options.hasReward
      ? {
          bossId: 'queen-test',
          bossName: '시험 여왕',
          choices: [rewardChoice],
        }
      : undefined,
    unlimitedInventory: options.unlimitedInventory ?? false,
  };
  return serializeSave(state);
}

async function loadSavedUiRun(page: Page, savedRun: string): Promise<void> {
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
  await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
}

test.describe('L1 장착 프리뷰와 아이템 인터페이스', () => {
  test('가방은 소모품 우선 표시, 같은 키 순서의 ID 선택, 실제 프리뷰와 0턴 탐색을 유지한다', async ({
    page,
  }) => {
    await loadSavedUiRun(page, makeEquipmentUiSave());
    const viewport = page.locator('.dungeon-viewport-frame');
    await page.keyboard.press('KeyI');

    const dialog = page.getByRole('dialog', { name: /가방/ });
    const options = dialog.getByRole('option');
    await expect(options).toHaveCount(4);
    await expect(options.nth(0)).toContainText('[a]');
    await expect(options.nth(0)).toContainText('치유 물약');
    await expect(options.nth(1)).toContainText('[b]');
    await expect(options.nth(1)).toContainText('마나 물약');
    await expect(options.nth(2)).toContainText('[c]');
    await expect(options.nth(2)).toContainText('가죽 갑옷');

    await page.keyboard.press('KeyC');
    await expect(options.nth(2)).toHaveClass(/selected/);
    await options.nth(3).click();
    await expect(options.nth(3)).toHaveClass(/selected/);
    await dialog.locator('.modal-action-bar .item-preview-details > summary').click();
    await expect(dialog.locator('.modal-action-bar')).toContainText('기본 사격 가능');
    await expect(dialog.locator('.modal-action-bar')).toContainText('원거리 위력');
    await expect(dialog.locator('.modal-action-bar')).toContainText('상태 이상');

    await page.setViewportSize({ width: 540, height: 720 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.quick-panel-row button').first()).toBeFocused();
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
  });

  test('상점 양쪽 목록은 두 분류와 복합 효과를 보여 주고 구매·판매 뒤 포커스를 유지한다', async ({
    page,
  }) => {
    await loadSavedUiRun(page, makeEquipmentUiSave({ hasShop: true }));
    const viewport = page.locator('.dungeon-viewport-frame');
    await page.getByRole('button', { name: '상점 (F)' }).click();
    const dialog = page.locator('.shop-modal');
    await expect(dialog).toBeVisible();

    const cards = dialog.locator('.morgue-card');
    await expect(cards.nth(0)).toContainText('소모품 (1)');
    await expect(cards.nth(0)).toContainText('장비 (1)');
    await expect(cards.nth(0)).toContainText('HP +10 회복 · MP +3 회복 · 상태 이상 해제');
    await expect(cards.nth(1)).toContainText('소모품 (2)');
    await expect(cards.nth(1)).toContainText('장비 (2)');

    await page.setViewportSize({ width: 600, height: 720 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await dialog.getByRole('button', { name: '구매 (20G)' }).click();
    await expect(page.locator('.status-banner')).toContainText('아이템을 구매했습니다 (0턴)');
    await expect(cards.nth(1)).toContainText('내 가방 (5/12)');
    expect(
      await dialog.evaluate((element) => element.contains(document.activeElement)),
    ).toBe(true);

    await cards.nth(1).getByRole('button', { name: /판매 \(/ }).first().click();
    await expect(page.locator('.status-banner')).toContainText('아이템을 판매했습니다 (0턴)');
    await expect(cards.nth(1)).toContainText('내 가방 (4/12)');
    expect(
      await dialog.evaluate((element) => element.contains(document.activeElement)),
    ).toBe(true);
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
  });

  test('빈 섹션과 무제한 가방의 12개 초과 항목을 방향키로 탐색한다', async ({ page }) => {
    await loadSavedUiRun(page, makeEquipmentUiSave({ inventorySize: 0 }));
    await page.keyboard.press('KeyI');
    let dialog = page.getByRole('dialog', { name: /가방/ });
    await expect(dialog).toContainText('소모품 (0)');
    await expect(dialog).toContainText('장비 (0)');
    await expect(dialog.getByText('없음')).toHaveCount(2);
    await page.keyboard.press('Escape');

    await page.reload();
    await page.keyboard.press('KeyM');
    await page.getByRole('button', { name: '저장 불러오기' }).click();
    await expect(page.locator('.status-banner')).toContainText('저장된 게임을 불러왔습니다');
    // Load a separate unlimited fixture without changing any game rules during the UI journey.
    await page.evaluate((save) => {
      window.localStorage.setItem('gulmasil:save:v1', save);
    }, makeEquipmentUiSave({ inventorySize: 13, unlimitedInventory: true }));
    await page.keyboard.press('KeyM');
    await page.getByRole('button', { name: '저장 불러오기' }).click();
    await expect(page.locator('.status-banner')).toContainText('저장된 게임을 불러왔습니다');
    await page.keyboard.press('KeyI');
    dialog = page.getByRole('dialog', { name: /가방/ });
    const options = dialog.getByRole('option');
    await expect(dialog.locator('#inventory-modal-title')).toContainText('13/∞');
    await expect(options).toHaveCount(13);
    await expect(options.nth(12)).toContainText('[↑↓]');
    await expect(options.nth(12)).not.toContainText('[m]');
    for (let index = 0; index < 12; index += 1) {
      await page.keyboard.press('ArrowDown');
    }
    await expect(options.nth(12)).toHaveClass(/selected/);
    await page.keyboard.press('KeyM');
    await expect(page.locator('#game-menu-title')).toHaveCount(0);
    await expect(page.locator('.dungeon-viewport-frame')).toHaveAttribute(
      'data-rendered-turn',
      '0',
    );
  });

  test('보상은 같은 장비 프리뷰를 쓰고 닫기·수령 모두 포커스와 턴을 보존한다', async ({ page }) => {
    await loadSavedUiRun(page, makeEquipmentUiSave({ hasReward: true }));
    const viewport = page.locator('.dungeon-viewport-frame');
    const rewardButton = page.getByRole('button', { name: '보스 보상 선택' });
    await rewardButton.click();
    const dialog = page.getByRole('dialog', { name: /보스 처치 보상/ });
    await expect(dialog).toContainText('고유');
    await dialog.locator('.item-preview-details > summary').click();
    await expect(dialog).toContainText('효과');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(rewardButton).toBeFocused();

    await rewardButton.click();
    await dialog.getByRole('button', { name: '선택 획득' }).click();
    await expect(page.locator('.status-banner')).toContainText('보상');
    await expect(page.locator('.quick-panel-row button').first()).toBeFocused();
    await expect(viewport).toHaveAttribute('data-rendered-turn', '0');
  });
});
