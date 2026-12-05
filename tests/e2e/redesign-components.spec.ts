import { expect, test } from '@playwright/test';

test('metric tooltip', async ({ page }) => {
  await page.goto('/');
  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: /^(Live|Latest post)/ }) });
  const value = section.locator('.metric').first();
  await expect(value).toBeVisible();
  const exact = await page.evaluate(async () => {
    const r = await fetch('/api/posts');
    const b = await r.json();
    const items = Array.isArray(b) ? b : (b.items ?? b.posts);
    return items[0].latest.views as number;
  });
  const expected = new Intl.NumberFormat('en-US').format(exact);
  await value.hover();
  await page.waitForTimeout(200);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(page.getByRole('tooltip')).toBeVisible({ timeout: 1000 });
  await expect(page.getByRole('tooltip')).toHaveText(expected);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
});
