import { expect, test } from '@playwright/test';

test('home loads with the demo badge', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Demo data')).toBeVisible();
});

test('posts list shows 8 seeded posts', async ({ page }) => {
  await page.goto('/posts');
  await expect(page.locator('main ul > li')).toHaveCount(8);
});

test('breakout post shows the hour-1 chart and the estimated split', async ({ page }) => {
  await page.goto('/posts');
  await page.getByRole('link', { name: /3 things I wish I knew before starting out/ }).click();
  await expect(page.getByText('Estimated follower split').first()).toBeVisible();
  await expect(page.locator('main canvas').first()).toBeVisible();
});

test('simulate new post shows the live card', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Simulate new post' }).click();
  await expect(page.getByRole('heading', { name: /^Live/ })).toBeVisible({ timeout: 30_000 });
  await page.goto('/posts');
  await expect(page.locator('main ul > li')).toHaveCount(9);
});

test('refresh button checks for new posts', async ({ page }) => {
  await page.goto('/posts');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText(/^(Updated|Found \d+ new posts?)/)).toBeVisible({ timeout: 30_000 });
});
