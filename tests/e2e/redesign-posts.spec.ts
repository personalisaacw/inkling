import { expect, test } from '@playwright/test';

test('posts rows show vs usual', async ({ page }) => {
  await page.goto('/posts');
  const rows = page.locator('main ul > li');
  // 8 seeded; earlier specs may have added more with Simulate (the demo database is shared).
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThanOrEqual(8);
  const figures = (await page.locator('main ul > li [data-vs-usual]').allTextContents()).map((t) => t.trim());
  expect(figures.some((t) => /^\d+\.\d×$/.test(t))).toBe(true);
  const classes = await page.locator('main ul > li [data-vs-usual]').evaluateAll((els) =>
    els
      .filter((e) => /^\d+\.\d×$/.test(e.textContent?.trim() ?? ''))
      .map((e) => ({ text: e.textContent?.trim() ?? '', cls: e.className })),
  );
  expect(classes.length).toBeGreaterThan(0);
  for (const c of classes) {
    const rounded = Number(c.text.replace('×', ''));
    expect(c.cls).toContain(rounded >= 1 ? 'text-signal-text' : 'text-ink-2');
  }
});

test.describe('at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('visible row text labels the figure as vs usual', async ({ page }) => {
    await page.goto('/posts');
    await expect(page.locator('main ul > li').first()).toBeVisible();
    // The sighted label is the aria-hidden span; the sr-only text would satisfy an innerText match on its own.
    const label = page.locator('main ul > li a [aria-hidden="true"]').filter({ hasText: 'vs usual' });
    await expect(label.first()).toBeVisible();
    expect(await label.count()).toBeGreaterThanOrEqual(8);
    // Exactly one accessible " vs usual" per row.
    const counts = await page.locator('main ul > li a').evaluateAll((as) =>
      as.map(
        (a) =>
          [...a.querySelectorAll('.sr-only')].filter((e) => e.getClientRects().length > 0 && /vs usual/.test(e.textContent ?? ''))
            .length,
      ),
    );
    expect(counts.every((n) => n === 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

test('vs usual carries its meaning in the row text for assistive tech', async ({ page }) => {
  await page.goto('/posts');
  await expect(page.locator('main ul > li').first()).toBeVisible();
  const rows = await page.locator('main ul > li a').allInnerTexts();
  expect(rows.some((t) => /\d+\.\d×\s*vs usual/.test(t.replace(/\n/g, ' ')))).toBe(true);
});
