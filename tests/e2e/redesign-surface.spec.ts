import { expect, test } from '@playwright/test';

test('surface set before paint', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'glass');
});

test('invalid stored surface falls back to depth', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'neon'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'depth');
});

test('glass backdrop falls back without a thumbnail', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  await page.route('**/api/posts', async (route) => {
    const res = await route.fetch();
    const posts = (await res.json()) as Array<Record<string, unknown>>;
    if (posts[0]) posts[0].thumbnailUrl = null;
    await route.fulfill({ response: res, json: posts });
  });
  await page.goto('/');
  const backdrop = page.locator('.backdrop-fallback');
  await expect(backdrop).toBeVisible();
  await expect(backdrop).toHaveAttribute('aria-hidden', 'true');
});

test('reduced transparency makes glass solid', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  await page.goto('/');
  const tile = page.locator('.tile').first();
  await expect(tile).toBeVisible();
  expect(await tile.evaluate((e) => getComputedStyle(e).backdropFilter)).not.toBe('none');
  await page.emulateMedia({ contrast: 'more' });
  expect(await tile.evaluate((e) => getComputedStyle(e).backdropFilter)).toBe('none');
});
