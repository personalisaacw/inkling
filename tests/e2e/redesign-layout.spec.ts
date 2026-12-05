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
