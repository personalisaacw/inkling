import { expect, test, type Page } from '@playwright/test';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Primary' });

test.describe('keep', () => {
  test('Primary nav has Home and Posts links with real hrefs', async ({ page }) => {
    await page.goto('/');
    const n = nav(page);
    await expect(n.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', '/');
    await expect(n.getByRole('link', { name: 'Posts', exact: true })).toHaveAttribute('href', '/posts');
  });

  test('Home is active only on /, Posts on /posts and /posts/$id', async ({ page }) => {
    const home = nav(page).getByRole('link', { name: 'Home', exact: true });
    const posts = nav(page).getByRole('link', { name: 'Posts', exact: true });

    await page.goto('/');
    await expect(home).toHaveAttribute('data-status', 'active');
    await expect(posts).not.toHaveAttribute('data-status', 'active');

    await page.goto('/posts');
    await expect(posts).toHaveAttribute('data-status', 'active');
    await expect(home).not.toHaveAttribute('data-status', 'active');

    await page.locator('main a[href^="/posts/"]').first().click();
    await page.waitForURL(/\/posts\/[^/]+$/);
    await expect(posts).toHaveAttribute('data-status', 'active');
    await expect(home).not.toHaveAttribute('data-status', 'active');
  });

  for (const [label, width, height] of [['390', 390, 844], ['1440', 1440, 900]] as const) {
    test(`nav links are at least 44px tall at ${label}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      for (const name of ['Home', 'Posts']) {
        const box = await nav(page).getByRole('link', { name, exact: true }).boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
    });
  }

  test('holding a nav link does not open the style gallery', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const box = await nav(page).getByRole('link', { name: 'Home', exact: true }).boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await expect(page.locator('.page-root')).not.toHaveAttribute('data-gallery', 'open');
  });

  test('style hint sits above the nav on phones', async ({ page }) => {
    await page.addInitScript(() => localStorage.removeItem('gd-surface-hint'));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const hint = page.getByRole('status').filter({ hasText: 'press and hold' });
    await expect(hint).toBeVisible();
    const h = await hint.boundingBox();
    const n = await nav(page).boundingBox();
    expect(h!.y + h!.height).toBeLessThanOrEqual(n!.y);
  });
});
