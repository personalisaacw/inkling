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
    await page.locator(CARD).first().waitFor({ timeout: 500 });
    expect(Date.now() - t0).toBeLessThan(500);
    // Saved details are capped at 12 (storage safety), so only a pile-up beyond that (a long suite run) may show a skeleton.
    const cards = await page.locator(CARD).count();
    expect(await page.locator('.skeleton').count()).toBeLessThanOrEqual(Math.max(0, cards - 12));
    // No network answer yet, so these are the saved numbers. The refresh still goes out by itself.
    await expect.poll(() => postsRequests).toBeGreaterThan(0);
    await page.waitForResponse((r) => new URL(r.url()).pathname === '/api/posts');
    await expect(page.locator(CARD).first()).toBeVisible();
  });

  test('saved numbers refresh without user action', async ({ page, request }) => {
    await firstVisit(page);
    const n = await page.locator(CARD).count();
    // A new post appears on the server while the app is closed.
    await request.post('/api/demo/simulate-post');
    await request.post('/api/demo/tick');
    await page.route('**/api/**', async (route) => {
      await new Promise((r) => setTimeout(r, 1000));
      await route.continue();
    });
    await page.reload({ waitUntil: 'commit' });
    await page.locator(CARD).first().waitFor({ timeout: 500 });
    expect(await page.locator(CARD).count()).toBe(n); // the saved list first
    await expect.poll(() => page.locator(CARD).count(), { timeout: 15_000 }).toBe(n + 1); // then the fresh one, untouched
  });

  test('every tracked post renders its chart from saved data, even with 6 or more', async ({ page, request }) => {
    // Top up to 6 tracked posts (earlier specs and repeats leave more behind; the save ceiling is 12).
    const tracked = async () => ((await (await request.get('/api/posts')).json()) as { status: string }[]).filter((p) => p.status !== 'complete').length;
    for (let n = await tracked(); n < 6; n++) await request.post('/api/demo/simulate-post');
    await request.post('/api/demo/tick');
    await firstVisit(page);
    await expect.poll(() => page.locator(CARD).count()).toBeGreaterThanOrEqual(6);
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('inkling-qc')!).state.queries.filter((q: { queryKey: string[] }) => q.queryKey[0] === 'post').length))
      .toBeGreaterThanOrEqual(6);
    await page.route('**/api/**', async (route) => {
      await new Promise((r) => setTimeout(r, 2000));
      await route.continue();
    });
    await page.reload({ waitUntil: 'commit' });
    await page.locator(CARD).first().waitFor({ timeout: 1500 });
    const cards = await page.locator(CARD).count();
    expect(cards).toBeGreaterThanOrEqual(6);
    expect(await page.locator('.skeleton').count()).toBeLessThanOrEqual(Math.max(0, cards - 12));
    if (cards <= 12) expect(await page.getByRole('img', { name: /^Views over time/ }).count()).toBe(cards);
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

  test('a second offline reopen still shows the saved numbers', async ({ page }) => {
    await firstVisit(page);
    await page.route('**/api/**', (route) => route.abort('internetdisconnected'));
    await page.reload();
    await page.locator(CARD).first().waitFor();
    await page.waitForTimeout(2500); // past the failed refetch and its retry, and the write that follows
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(await page.evaluate(() => localStorage.getItem('inkling-qc'))).not.toBeNull();
    await page.reload();
    await page.locator(CARD).first().waitFor();
    await page.waitForTimeout(2500);
    await expect(page.locator(CARD).first()).toBeVisible();
    await expect(page.getByText("Can't load your data")).toHaveCount(0);
  });

  test('expired session discards saved data', async ({ page }) => {
    await firstVisit(page);
    await page.route('**/api/**', (route) => route.fulfill({ status: 401, body: '{}' }));
    await page.reload();
    // The phone shell mounts every tab page, and Posts shows the same error: Home's is the one on screen.
    await expect(page.getByText('Sign in to see your posts').first()).toBeVisible();
    await expect(page.locator(CARD)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('inkling-qc'))).toBeNull();
  });
});
