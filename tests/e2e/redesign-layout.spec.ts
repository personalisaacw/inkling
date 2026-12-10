import { brand } from '../../src/brand/brand';
import { expect, test } from '@playwright/test';

for (const route of ['/', '/posts', '/posts/:first']) {
  test(`no horizontal overflow at 390 on ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let path = route;
    if (route.includes(':first')) {
      const res = await page.request.get('/api/posts');
      const body = await res.json();
      const items = Array.isArray(body) ? body : (body.items ?? body.posts);
      path = `/posts/${items[0].id}`;
    }
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
}

test('header shows the Inkling lockup', async ({ page }) => {
  await page.goto('/');
  const header = page.locator('header');
  await expect(header).toContainText(brand.name);
  await expect(header.locator('svg').first()).toBeVisible();
});

test('tab bar never covers main content at 390', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/posts');
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const last = page.locator('main ul > li').last();
  await expect(last).toBeVisible();
  const lastBox = await last.boundingBox();
  const navBox = await page.locator('nav[aria-label="Primary"]').boundingBox();
  expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(navBox!.y);
});

test('Primary nav floats: bottom on phones, top centre on desktop', async ({ page }) => {
  const nav = page.locator('nav[aria-label="Primary"]');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const m = await nav.boundingBox();
  expect(m!.y + m!.height).toBeLessThanOrEqual(844 - 16);
  expect(m!.x).toBeGreaterThanOrEqual(16);
  expect(m!.x + m!.width).toBeLessThanOrEqual(390 - 16);
  expect(Math.abs(m!.x + m!.width / 2 - 195)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1440, height: 900 });
  const h = await nav.boundingBox();
  const header = await page.locator('header').boundingBox();
  expect(h!.y).toBeGreaterThanOrEqual(0);
  expect(h!.y + h!.height).toBeLessThanOrEqual(header!.y + header!.height + 1);
  expect(Math.abs(h!.x + h!.width / 2 - 720)).toBeLessThanOrEqual(1);
});
