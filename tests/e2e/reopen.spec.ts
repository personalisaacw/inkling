import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const CARD = '.stagger-panel a[href^="/posts/"]';

/** First visit: let Home load and the saved copy be written (hiding the page writes it at once). */
async function firstVisit(page: Page) {
  await page.goto('/');
  await page.locator(CARD).first().waitFor();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('inkling-qc'))).not.toBeNull();
}

test.describe('reopen from the saved cache', () => {
  test('reopen shows saved numbers before the network answers', async ({ page }) => {
    await firstVisit(page);
    let postsRequests = 0;
    await page.route('**/api/**', async (route) => {
      if (new URL(route.request().url()).pathname === '/api/posts') postsRequests++;
      await new Promise((r) => setTimeout(r, 2000));
      await route.continue();
    });
    const t0 = Date.now();
    await page.reload({ waitUntil: 'commit' });
    await page.locator(CARD).first().waitFor({ timeout: 1500 });
    expect(Date.now() - t0).toBeLessThan(1500);
    // Only the newest 5 tracked posts' details are saved, so a 6th card (a busy day) may still load its own chart.
    const cards = await page.locator(CARD).count();
    expect(await page.locator('.skeleton').count()).toBeLessThanOrEqual(Math.max(0, cards - 5));
    // No network answer yet, so these are the saved numbers. The refresh still goes out by itself.
    await expect.poll(() => postsRequests).toBeGreaterThan(0);
    await page.waitForResponse((r) => new URL(r.url()).pathname === '/api/posts');
    await expect(page.locator(CARD).first()).toBeVisible();
  });

  test('saved numbers refresh without user action', async ({ page, request }) => {
    await firstVisit(page);
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('inkling-qc')!).state.queries.find((q: { queryKey: string[] }) => q.queryKey[0] === 'health').state.dataUpdatedAt as number);
    await request.post('/api/demo/tick');
    await page.reload();
    await page.locator(CARD).first().waitFor();
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('inkling-qc')!).state.queries.find((q: { queryKey: string[] }) => q.queryKey[0] === 'health').state.dataUpdatedAt as number))
      .toBeGreaterThan(before);
  });

  test('offline reopen keeps saved numbers', async ({ page }) => {
    await firstVisit(page);
    await page.route('**/api/**', (route) => route.abort('internetdisconnected'));
    await page.reload();
    await page.locator(CARD).first().waitFor();
    await page.waitForTimeout(2500); // past the failed refetch and its retry
    await expect(page.locator(CARD).first()).toBeVisible();
    await expect(page.getByText("Can't load your data")).toHaveCount(0);
  });

  test('expired session discards saved data', async ({ page }) => {
    await firstVisit(page);
    await page.route('**/api/**', (route) => route.fulfill({ status: 401, body: '{}' }));
    await page.reload();
    await expect(page.getByText('Sign in to see your posts')).toBeVisible();
    await expect(page.locator(CARD)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('inkling-qc'))).toBeNull();
  });
});
