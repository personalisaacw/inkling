import { expect, test, type Page } from '@playwright/test';

/** Every non-`none` view-transition-name among elements that are actually rendered (display:none ones never take part). */
const names = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((e) => e.getClientRects().length > 0)
      .map((e) => getComputedStyle(e).viewTransitionName)
      .filter((n) => n && n !== 'none'),
  );

const firstRowId = async (page: Page) => {
  const href = await page.locator('main ul > li a').first().getAttribute('href');
  return href!.split('/').pop()!;
};

test('posts row and detail share transition names', async ({ page }) => {
  await page.goto('/posts');
  const link = page.locator('main ul > li a').first();
  await expect(link).toBeVisible();
  const id = await firstRowId(page);
  const rowThumb = link.locator('img, div[aria-hidden]').first();
  expect(await rowThumb.evaluate((e) => getComputedStyle(e).viewTransitionName)).toBe(`th-${id}`);
  await link.click();
  const header = page.locator('main header').first();
  await expect(header.getByRole('heading', { level: 1 })).toBeVisible();
  const detailThumb = header.locator('img, div[aria-hidden]').first();
  expect(await detailThumb.evaluate((e) => getComputedStyle(e).viewTransitionName)).toBe(`th-${id}`);
  expect(await header.getByRole('heading', { level: 1 }).evaluate((e) => getComputedStyle(e).viewTransitionName)).toBe(`tt-${id}`);
  await expect(page.getByRole('region', { name: 'Stats' })).toBeVisible();
  expect(await names(page)).toContain(`vv-${id}`);
});

test('transition names are unique on every page', async ({ page }) => {
  const unique = async (label: string) => {
    const all = await names(page);
    expect(new Set(all).size, `${label}: ${all.join(', ')}`).toBe(all.length);
    return all;
  };
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Open post' })).toBeVisible();
  const home = await unique('home');
  expect(home.length).toBeGreaterThan(0);
  await page.goto('/posts');
  await expect(page.locator('main ul > li a').first()).toBeVisible();
  const posts = await unique('posts');
  expect(posts.length).toBeGreaterThan(0);
  await page.locator('main ul > li a').first().click();
  await expect(page.getByRole('region', { name: 'Stats' })).toBeVisible();
  const detail = await unique('detail');
  expect(detail.length).toBe(3);
  await page.getByRole('button', { name: 'Analytical view' }).click();
  await expect(page.getByRole('region', { name: 'Metrics compared' })).toBeVisible();
  expect((await unique('detail analytical')).length).toBe(3);
});

test('no console errors during navigation', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.getByRole('link', { name: 'Open post' }).click();
  await expect(page.getByRole('region', { name: 'Views chart' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Open post' })).toBeVisible();
  await page.getByRole('link', { name: 'Posts', exact: true }).first().click();
  await page.locator('main ul > li a').first().click();
  await expect(page.getByRole('region', { name: 'Views chart' })).toBeVisible();
  await page.goBack();
  await expect(page.locator('main ul > li a').first()).toBeVisible();
  expect(errors).toEqual([]);
});

/** Count document.startViewTransition calls (the router's switch for view transitions). */
async function countTransitions(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __vt: number };
    w.__vt = 0;
    const orig = document.startViewTransition?.bind(document);
    if (orig) document.startViewTransition = ((cb: never) => (w.__vt++, orig(cb))) as typeof document.startViewTransition;
  });
  return () => page.evaluate(() => (window as unknown as { __vt: number }).__vt);
}

test('navigation runs a view transition, the first load does not', async ({ page }) => {
  const count = await countTransitions(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Open post' })).toBeVisible();
  expect(await count()).toBe(0);
  await page.getByRole('link', { name: 'Open post' }).click();
  await expect(page.getByRole('region', { name: 'Views chart' })).toBeVisible();
  expect(await count()).toBeGreaterThan(0);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('navigation is instant: no view transition', async ({ page }) => {
    const count = await countTransitions(page);
    await page.goto('/');
    await page.getByRole('link', { name: 'Open post' }).click();
    await expect(page.getByRole('region', { name: 'Views chart' })).toBeVisible();
    expect(await count()).toBe(0);
  });
});
