import { expect, test } from '@playwright/test';

const cards = (page: import('@playwright/test').Page) =>
  page
    .locator('section[aria-labelledby]')
    .filter({ has: page.getByRole('img', { name: /^Views over time/ }) });

async function simulate(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Simulate new post' }).click();
  await expect.poll(() => cards(page).count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
}

test('home lists every tracked post, newest Live then Tracking', async ({ page }) => {
  test.setTimeout(90_000);
  await simulate(page);
  await expect(cards(page).first().getByRole('heading', { name: /^Live/ })).toBeVisible();
  await expect(cards(page).last().getByRole('heading', { name: 'Tracking' })).toBeVisible();
});

test('every card has a thumbnail before its caption', async ({ page }) => {
  test.setTimeout(90_000);
  await simulate(page);
  const n = await cards(page).count();
  for (let i = 0; i < n; i++) {
    const c = cards(page).nth(i);
    await expect(c.locator('img:not([role="img"]), :text-matches("^(Reel|Post)$")').first()).toBeAttached();
  }
});

test('account tiles stay in view while scrolling the cards (desktop)', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await simulate(page);
  await cards(page).last().scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const f = page.locator('[data-tile="support"]').first();
  const b = (await f.boundingBox())!;
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height).toBeLessThanOrEqual(900);
});

test('mobile stacks cards above the account tiles without horizontal scroll', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await simulate(page);
  await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // The goal tile is pinned above the cards on phones; the account tiles (Followers, Audience) follow them.
  const tile = (await page.locator('[data-tile="support"]:not([data-goal-tile])').first().boundingBox())!;
  const n = await cards(page).count();
  for (let i = 0; i < n; i++) {
    const b = (await cards(page).nth(i).boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(tile.y + 1);
  }
});

test('one failing post detail only affects its own card', async ({ page }) => {
  test.setTimeout(90_000);
  await simulate(page);
  const href = await cards(page).first().getByRole('link', { name: /Open post/ }).getAttribute('href');
  const id = decodeURIComponent(href!.split('/').pop()!);
  await page.route(`**/api/posts/${encodeURIComponent(id)}`, (r) => r.fulfill({ status: 500, json: { error: 'boom' } }));
  // A reopen would show this post's saved numbers (and keep them on a failed refresh). This test is the cold case.
  await page.addInitScript(() => localStorage.removeItem('inkling-qc'));
  await page.reload();
  await expect(page.getByText('Chart unavailable')).toHaveCount(1, { timeout: 20_000 });
  await expect(page.getByRole('img', { name: /^Views over time/ })).toHaveCount(await page.locator('section[aria-labelledby]').count() - 1);
});
