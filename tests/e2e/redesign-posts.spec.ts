import { expect, test } from '@playwright/test';

test('posts rows show vs usual', async ({ page }) => {
  await page.goto('/posts');
  const rows = page.locator('main ul > li');
  // 8 seeded; earlier specs may have added more with Simulate (the demo database is shared).
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThanOrEqual(8);
  const figures = (await page.locator('main ul > li [data-vs-usual]').allTextContents()).map((t) => t.trim());
  expect(figures.some((t) => /^\d+\.\d×$/.test(t))).toBe(true);
});

test('vs usual carries its meaning in the row text for assistive tech', async ({ page }) => {
  await page.goto('/posts');
  await expect(page.locator('main ul > li').first()).toBeVisible();
  const rows = await page.locator('main ul > li a').allInnerTexts();
  expect(rows.some((t) => /\d+\.\d×\s*vs usual/.test(t.replace(/\n/g, ' ')))).toBe(true);
});
