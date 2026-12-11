import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, surface: string) {
  await page.addInitScript((s) => {
    localStorage.setItem('gd-surface', s);
    const w = window as unknown as { __raf: number };
    w.__raf = 0;
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      w.__raf++;
      return orig(cb);
    };
  }, surface);
  await page.goto('/');
  await expect(page.locator('.tile').first()).toBeVisible();
  // The hero chart loads as its own chunk now; wait for it so the frame baseline is taken after its draw-in starts.
  await expect(page.locator('main canvas').first()).toBeVisible();
}

const vars = (page: Page, i: number) =>
  page.locator('.tile').nth(i).evaluate((el) => {
    const s = (el as HTMLElement).style;
    return { edge: s.getPropertyValue('--edge'), fill: s.getPropertyValue('--fill'), lx: s.getPropertyValue('--lx') };
  });
const raf = (page: Page) => page.evaluate(() => (window as unknown as { __raf: number }).__raf);
/** Waits until the page stops requesting frames (the Home chart's 600ms ECharts draw-in uses rAF), so a baseline is steady. */
async function frameQuiet(page: Page) {
  let last = -1;
  await expect
    .poll(async () => {
      const n = await raf(page);
      const quiet = n === last;
      last = n;
      return quiet;
    }, { intervals: [300] })
    .toBe(true);
}

test('spotlight lights the tile under and near the pointer, then settles with no rAF', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, 'spotlight');
  await expect(page.locator('.tile').first()).toBeVisible();
  const box = (await page.locator('.tile').first().boundingBox())!;
  // Inside the first tile: full edge and wash.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await expect.poll(async () => Number((await vars(page, 0)).edge)).toBeGreaterThan(0.95);
  expect(Number((await vars(page, 0)).fill)).toBeGreaterThan(0.9);
  // Leaving the grid fades every tile out.
  await page.mouse.move(2, 2);
  await expect.poll(async () => Number((await vars(page, 0)).edge), { timeout: 3000 }).toBe(0);
  // Settled: no further frames requested.
  await frameQuiet(page);
  const before = await raf(page);
  await page.waitForTimeout(500);
  expect(await raf(page)).toBe(before);
});

test('depth surface is inert: no vars written, no frames requested by pointer moves', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, 'depth');
  await frameQuiet(page);
  const before = await raf(page);
  const box = (await page.locator('.tile').first().boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20, { steps: 5 });
  await page.waitForTimeout(300);
  expect((await vars(page, 0)).edge).toBe('');
  expect(await raf(page)).toBe(before);
});
