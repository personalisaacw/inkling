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
