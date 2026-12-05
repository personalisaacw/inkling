import { expect, test, type Page } from '@playwright/test';

test('surface set before paint', async ({ page }) => {
  // Record the first data-surface value seen from the earliest moment the document exists.
  await page.addInitScript(() => {
    localStorage.setItem('gd-surface', 'glass');
    const w = window as unknown as { __first?: string | null };
    const grab = () => {
      if (w.__first === undefined && document.documentElement.hasAttribute('data-surface'))
        w.__first = document.documentElement.getAttribute('data-surface');
    };
    new MutationObserver(grab).observe(document, { attributes: true, subtree: true, childList: true });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  // Module scripts are deferred, so at DOMContentLoaded only the inline head script has run.
  expect(await page.evaluate(() => document.documentElement.dataset.surface)).toBe('glass');
  expect(await page.evaluate(() => (window as unknown as { __first?: string }).__first)).toBe('glass');
});

test('invalid stored surface falls back to depth', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'neon'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'depth');
});

async function mockFirstPost(page: Page, thumbnailUrl: string | null) {
  const seen: unknown[] = [];
  await page.route('**/api/posts', async (route) => {
    const res = await route.fetch();
    const posts = (await res.json()) as Array<Record<string, unknown>>;
    if (posts[0]) posts[0].thumbnailUrl = thumbnailUrl;
    seen.push(posts[0]?.thumbnailUrl);
    await route.fulfill({ response: res, json: posts });
  });
  return seen;
}

test('glass backdrop falls back without a thumbnail', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  const seen = await mockFirstPost(page, null);
  await page.goto('/');
  const backdrop = page.locator('.backdrop-fallback');
  await expect(backdrop).toBeVisible();
  await expect(backdrop).toHaveAttribute('aria-hidden', 'true');
  // The mock really served a null thumbnail for the first post.
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every((u) => u === null)).toBe(true);
  await expect(page.locator('.glass-backdrop img')).toHaveCount(0);
});

test('glass backdrop falls back when the thumbnail 404s', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-surface', 'glass'));
  const seen = await mockFirstPost(page, '/missing-thumb.png');
  await page.route('**/missing-thumb.png', (route) => route.fulfill({ status: 404, body: 'nope' }));
  await page.goto('/');
  await expect(page.locator('.backdrop-fallback')).toBeVisible();
  expect(seen[0]).toBe('/missing-thumb.png');
  await expect(page.locator('.glass-backdrop img')).toHaveCount(0);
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
