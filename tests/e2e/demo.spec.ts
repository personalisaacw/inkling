import { expect, test } from '@playwright/test';

test('home loads with the demo badge', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Demo data')).toBeVisible();
});

test('posts list shows 8 seeded posts', async ({ page }) => {
  await page.goto('/posts');
  await expect(page.locator('main ul > li')).toHaveCount(8);
});

test('breakout post shows the simplified follower vs non-follower chart', async ({ page }) => {
  await page.goto('/posts');
  await page.getByRole('link', { name: /3 things I wish I knew before starting out/ }).click();
  await expect(page.getByRole('heading', { name: 'Follower vs non-follower' })).toBeVisible();
  await expect(page.getByText('Estimated follower split')).toHaveCount(0);
  const panel = page.getByRole('region', { name: 'Follower vs non-follower' });
  await expect(panel.getByText('Non-follower', { exact: true })).toBeVisible();
  await expect(panel.getByText('Follower', { exact: true })).toBeVisible();
  await expect(panel.getByText(/missed capture/i)).toHaveCount(0);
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

async function openBreakoutPost(page: import('@playwright/test').Page) {
  await page.goto('/posts');
  await page.getByRole('link', { name: /3 things I wish I knew before starting out/ }).click();
  await expect(page.locator('main header')).toBeVisible();
}

test('post detail shows the simple view by default', async ({ page }) => {
  await openBreakoutPost(page);
  const stats = page.getByRole('region', { name: 'Stats' });
  await expect(stats).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analytical view' })).toHaveAttribute('aria-pressed', 'false');
  await expect(stats.getByText('Views').first()).toBeVisible();
  await expect(stats.getByText('%').first()).toBeVisible();
});

test('view toggle and range are remembered', async ({ page }) => {
  await openBreakoutPost(page);
  const toggle = page.getByRole('button', { name: 'Analytical view' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Metrics compared' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Stats' })).toBeHidden();
  const r15 = page.getByRole('button', { name: 'Last 15 posts' });
  await r15.click();
  await expect(r15).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/avg of last \d+/).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Analytical view' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Last 15 posts' })).toHaveAttribute('aria-pressed', 'true');
});

test('post header time is relative, without "Posted"', async ({ page }) => {
  await openBreakoutPost(page);
  const header = page.locator('main header');
  await expect(header.getByText(/^\d+ (min|h|d) ago$|^just now$/)).toBeVisible();
  await expect(header.getByText('Posted')).toHaveCount(0);
});

test('post page has a refresh button', async ({ page }) => {
  await openBreakoutPost(page);
  await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible();
});
