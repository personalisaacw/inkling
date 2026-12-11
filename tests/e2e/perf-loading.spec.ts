import { expect, test, type Page } from '@playwright/test';

// Service workers would serve (and precache) every chunk; block them so the network tells the truth.
test.use({ serviceWorkers: 'block' });

const jsResources = (page: Page) =>
  page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((e) => new URL(e.name).pathname.endsWith('.js'))
      .map((e) => ({ url: new URL(e.name).pathname, size: (e as PerformanceResourceTiming).encodedBodySize })),
  );

// Deviation from the task brief: Home legitimately uses ECharts through its hero chart, so the JS budget below
// excludes that chunk; what must stay off Home is the Growth and Post screens. Home's hero tile draws a chart, so its chart chunks (EChart, ViewsChart) legitimately load in parallel with the
// hero's data. What must not load on Home is the Growth and Post screens, and the entry chunk must not hold ECharts.
const SCREEN_CHUNK = /GrowthPage|PostPage/i;
const HERO_CHART_CHUNK = /EChart|ViewsChart/i;

async function coldHome(page: Page, { idle = true } = {}) {
  // With idle off, the preload never fires, so the first-load check cannot race it.
  if (!idle) await page.addInitScript(() => Object.assign(window, { requestIdleCallback: () => 0 }));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.goto('/');
  await page.locator('a[href^="/posts/"]').first().waitFor();
}

test.describe('chart code loading', () => {
  test('Home loads no other screens and the entry stays under 150 KB of JS', async ({ page }) => {
    await coldHome(page, { idle: false });
    const js = await jsResources(page);
    expect(js.length).toBeGreaterThan(0);
    expect(js.filter((r) => SCREEN_CHUNK.test(r.url))).toEqual([]);
    expect(js.filter((r) => !HERO_CHART_CHUNK.test(r.url)).reduce((n, r) => n + r.size, 0)).toBeLessThan(150_000);
  });

  test('hero chart appears within 100 ms of its data arriving', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __chartAt?: number };
      const tick = () => {
        if (document.querySelector('main section.tile canvas')) w.__chartAt = performance.now();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto('/');
    await page.locator('main section.tile canvas').first().waitFor();
    await page.waitForFunction(() => (window as unknown as { __chartAt?: number }).__chartAt !== undefined);
    const gap = await page.evaluate(() => {
      const detail = performance.getEntriesByType('resource').find((e) => /\/api\/posts\/[^/?]+(\?|$)/.test(e.name));
      return detail ? (window as unknown as { __chartAt: number }).__chartAt - detail.responseEnd : null;
    });
    expect(gap).not.toBeNull();
    expect(gap!).toBeLessThan(100);
  });

  test('Growth and Post chunks are preloaded when idle', async ({ page }) => {
    await coldHome(page);
    await page.waitForTimeout(3000);
    const urls = (await jsResources(page)).map((r) => r.url);
    expect(urls.some((u) => /GrowthPage/i.test(u))).toBe(true);
    expect(urls.some((u) => /PostPage/i.test(u))).toBe(true);
  });

  test('Growth still renders its chart on direct load and after a fast click', async ({ page }) => {
    await page.goto('/growth');
    await expect(page.locator('main canvas').first()).toBeVisible();
    await page.goto('/');
    await page.locator('[data-followers-tile]').getByRole('link').click();
    await expect(page).toHaveURL(/\/growth$/);
    await expect(page.locator('main canvas').first()).toBeVisible();
  });

  test('a post still renders its chart', async ({ page }) => {
    // The seeded breakout post always has history to draw (other specs add newer, empty posts).
    await page.goto('/posts');
    await page.getByRole('link', { name: /3 things I wish I knew before starting out/ }).last().click();
    await expect(page).toHaveURL(/\/posts\//);
    await expect(page.locator('main canvas').first()).toBeVisible();
  });
});
