import { expect, test } from '@playwright/test';

test('home shows the your-usual chip and the views chart after Simulate', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Simulate new post' }).click();
  await expect(page.getByRole('heading', { name: /^Live/ }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('section[aria-labelledby^="latest-heading"]').getByRole('img', { name: /^Views over time/ })).toBeVisible();
  // The CI demo server has no scheduler (the cron is only in `npm run demo`), so fire the second capture by hand.
  // The first capture is at age 0 with no views to compare, so the chip needs this one.
  await page.waitForTimeout(61_000);
  await page.request.post('/api/demo/tick');
  await page.reload();
  await expect(page.locator('section[aria-labelledby^="latest-heading"]').getByText(/× your usual/)).toBeVisible({ timeout: 30_000 });
  // The compact readout leaves the ratio to the chip above it.
  await expect(page.locator('section[aria-labelledby^="latest-heading"] [aria-live]')).not.toContainText('your usual');
});

test('home is a bento on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const hero = page.locator('section[aria-labelledby^="latest-heading"]');
  const first = page.locator('[data-tile="support"]').first();
  await expect(hero).toBeVisible();
  await expect(first).toBeVisible();
  // Measure after the entrance stagger has finished (tiles are mid-rise before that).
  await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
  const h = (await hero.boundingBox())!;
  const s = (await first.boundingBox())!;
  expect(h.width).toBeGreaterThan(1.8 * s.width);
  expect(Math.abs(h.y - s.y)).toBeLessThan(1);
});

test('home stacks on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const hero = page.locator('section[aria-labelledby^="latest-heading"]');
  await expect(hero).toBeVisible();
  // Measure after the entrance stagger has finished (tiles are mid-rise before that).
  await expect(page.locator('.stagger[data-staggered]')).toBeAttached();
  const h = (await hero.boundingBox())!;
  // The goal tile is pinned above the hero on phones (see weekly-goal.spec.ts); the other tiles follow it.
  const tiles = page.locator('[data-tile="support"]:not([data-goal-tile])');
  await expect(tiles.first()).toBeVisible();
  const n = await tiles.count();
  expect(n).toBeGreaterThanOrEqual(2);
  for (let i = 0; i < n; i++) {
    const b = (await tiles.nth(i).boundingBox())!;
    expect(h.y).toBeLessThan(b.y);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('home shows "Chart unavailable" when the post detail fails', async ({ page }) => {
  await page.route('**/api/posts/*', (route) => route.fulfill({ status: 500, json: { error: 'boom' } }));
  await page.goto('/');
  await expect(page.getByText('Chart unavailable').first()).toBeVisible({ timeout: 15_000 });
});

test('home support tiles no longer carry the per-post Non-followers or Capture metrics', async ({ page }) => {
  await page.goto('/');
  const support = page.locator('[data-tile="support"]');
  await expect(support.first()).toBeVisible();
  await expect(support.getByText('Capture', { exact: true })).toHaveCount(0);
  // The Audience tile's own "Non-followers" breakdown label is separate; the standalone metric tile is gone.
  await expect(page.locator('[data-tile="support"] .label', { hasText: /^Non-followers$/ })).toHaveCount(
    await page.locator('[data-tile="support"] .border-series-nonfollower .label').count(),
  );
});
