import { expect, test, type Page } from '@playwright/test';

/**
 * The Web Animations settle engine is off in production (SETTLE_ENGINE = 'raf'), kept as a documented fallback.
 * ?swipe-test=1&swipe-engine=waapi forces it so the interrupt paths stay covered: a retarget or a catch must continue
 * from where the track is, never jump back to where the previous settle began.
 */
const nav = (page: Page) => page.getByRole('navigation', { name: 'Primary' });
const tab = (page: Page, name: string) => nav(page).getByRole('link', { name, exact: true });
const MAX_STEP = 120; // px per frame; the full 780 px slide moves at most ~60 px per frame

async function sample(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __x: number[] };
    w.__x = [];
    const tr = document.querySelector('.swipe-track')!;
    const f = () => {
      w.__x.push(new DOMMatrixReadOnly(getComputedStyle(tr).transform).m41);
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
}
const steps = async (page: Page) => {
  const xs = await page.evaluate(() => (window as unknown as { __x: number[] }).__x);
  return { xs, worst: Math.max(...xs.slice(1).map((x, i) => Math.abs(x - xs[i]))) };
};

test.describe('waapi settle engine (forced by a test flag)', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test.beforeEach(async ({ page }) => {
    await page.goto('/?swipe-test=1&swipe-engine=waapi');
    await expect(page.locator('.swipe-page[data-i="2"]').getByRole('group', { name: /Chart values/ })).toBeAttached({ timeout: 15_000 });
    await sample(page);
  });

  test('the forced engine really animates the track', async ({ page }) => {
    await tab(page, 'Growth').tap();
    await expect.poll(() => page.evaluate(() => document.querySelector('.swipe-track')!.getAnimations().length)).toBeGreaterThan(0);
    await expect(page).toHaveURL(/\/growth$/);
  });

  test('a pill tap during a settle retargets from where the track is', async ({ page }) => {
    await tab(page, 'Growth').tap();
    await page.waitForTimeout(130);
    await tab(page, 'Posts').tap();
    await expect(page).toHaveURL(/\/posts$/);
    await page.waitForTimeout(800);
    const { xs, worst } = await steps(page);
    expect(Math.min(...xs)).toBeLessThan(-100); // it did slide
    expect(worst).toBeLessThan(MAX_STEP);
  });

  test('two quick taps end on one tab with no jump', async ({ page }) => {
    await tab(page, 'Posts').tap();
    await page.waitForTimeout(90);
    await tab(page, 'Growth').tap();
    await expect(page).toHaveURL(/\/growth$/);
    await page.waitForTimeout(800);
    expect((await steps(page)).worst).toBeLessThan(MAX_STEP);
  });

  test('a finger catching a settling slide takes it where it is', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, x = 0, y = 0) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    await tab(page, 'Growth').tap();
    await page.waitForTimeout(130);
    await touch('touchStart', 200, 500);
    for (let i = 1; i <= 6; i++) {
      await touch('touchMove', 200 + i * 6, 500);
      await page.waitForTimeout(17);
    }
    await touch('touchEnd');
    await page.waitForTimeout(1200);
    expect((await steps(page)).worst).toBeLessThan(MAX_STEP);
  });
});
