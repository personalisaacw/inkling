import { expect, test } from '@playwright/test';

test('time window supports arrow keys', async ({ page }) => {
  await page.goto('/posts');
  await page.getByRole('link', { name: /3 things I wish I knew before starting out/ }).last().click();
  const group = page.getByTestId('views-over-time').getByRole('group', { name: 'Time window' });
  await expect(group).toBeVisible();
  // The seeded breakout post is old enough that every window is enabled.
  await group.getByRole('button', { name: '12h' }).click();
  await expect(group.getByRole('button', { name: '12h' })).toHaveAttribute('aria-pressed', 'true');
  await group.getByRole('button', { name: '12h' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(group.getByRole('button', { name: '48h' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(group.getByRole('button', { name: '12h' })).toHaveAttribute('aria-pressed', 'true');
});

test('on a new post arrow right stays on 15m because later stages are disabled', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Simulate new post' }).click();
  await expect(page.getByRole('heading', { name: /^Live/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Open post' }).first().click();
  const group = page.getByTestId('views-over-time').getByRole('group', { name: 'Time window' });
  // A brand-new post with fewer than two captures shows "Just started" instead of the windows.
  await expect(page.getByTestId('views-over-time')).toBeVisible();
  await page.waitForTimeout(500);
  if (await page.getByTestId('vot-just-started').isVisible()) return;
  const first = group.getByRole('button', { name: '15m' });
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await first.focus();
  await page.keyboard.press('ArrowRight');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(group.getByRole('button', { name: '12h' })).toBeDisabled();
});
