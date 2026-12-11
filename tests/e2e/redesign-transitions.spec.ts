import { expect, test, type Page } from '@playwright/test';

/** Every non-`none` view-transition-name among elements that are actually rendered (display:none ones never take part). */
const names = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((e) => e.getClientRects().length > 0)
      .map((e) => getComputedStyle(e).viewTransitionName)
      .filter((n) => n && n !== 'none' && n !== 'pill-nav'), // pill-nav is chrome, not a shared element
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
  await expect(page.locator('section[aria-labelledby^="latest-heading"]').getByRole('link', { name: 'Open post' })).toBeVisible();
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

/**
 * Wait for view transitions to finish. A transition's animations only exist once it is "ready" (a frame after the DOM
 * swap), so "no animations right now" can be true just before one starts. Require 8 consecutive quiet frames instead.
 */
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let quiet = 0;
        const tick = () => {
          const busy = document.getAnimations().some((an) => String((an.effect as KeyframeEffect | null)?.pseudoElement ?? '').startsWith('::view-transition'));
          quiet = busy ? 0 : quiet + 1;
          if (quiet >= 8) resolve();
          else requestAnimationFrame(tick);
        };
        tick();
      }),
  );

test('no console errors during navigation', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.locator('section[aria-labelledby^="latest-heading"]').getByRole('link', { name: 'Open post' }).click();
  await expect(page.getByTestId('views-over-time')).toBeVisible();
  await settle(page);
  await page.goBack();
  await expect(page.locator('section[aria-labelledby^="latest-heading"]').getByRole('link', { name: 'Open post' })).toBeVisible();
  // Let the back transition finish; a click mid-transition skips it and logs an AbortError.
  await settle(page);
  await page.getByRole('link', { name: 'Posts', exact: true }).first().click();
  await expect(page.locator('main ul > li a').first()).toBeVisible();
  await settle(page);
  await page.locator('main ul > li a').first().click();
  await expect(page.getByTestId('views-over-time')).toBeVisible();
  await settle(page);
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
  await expect(page.locator('section[aria-labelledby^="latest-heading"]').getByRole('link', { name: 'Open post' })).toBeVisible();
  expect(await count()).toBe(0);
  await page.locator('section[aria-labelledby^="latest-heading"]').getByRole('link', { name: 'Open post' }).click();
  await expect(page.getByTestId('views-over-time')).toBeVisible();
  expect(await count()).toBeGreaterThan(0);
});

const animName = (page: Page, sel: string) =>
  page.locator(sel).first().evaluate((e) => getComputedStyle(e).animationName);

test('a direct load of post detail still staggers the header block', async ({ page }) => {
  await page.goto('/posts');
  const href = await page.locator('main ul > li a').first().getAttribute('href');
  await page.goto(href!);
  await expect(page.getByRole('region', { name: 'Stats' })).toBeVisible();
  expect(await animName(page, 'main header')).not.toBe('none');
});

test('arriving by view transition, the shared-element blocks skip the entrance', async ({ page }) => {
  await page.goto('/posts');
  await expect(page.locator('main ul > li a').first()).toBeVisible();
  await page.locator('main ul > li a').first().click();
  await expect(page.getByRole('region', { name: 'Stats' })).toBeVisible();
  expect(await animName(page, 'main header')).toBe('none');
  // Other blocks of the same screen still stagger.
  expect(await animName(page, '[aria-label="Stats"] + *')).not.toBe('none');
});

test('a missing post shows the not-found state fast (the loader does not retry a 404)', async ({ page }) => {
  await page.goto('/posts');
  await expect(page.locator('main ul > li a').first()).toBeVisible();
  await page.evaluate(() => {
    history.pushState({}, '', '/posts/does-not-exist-xyz');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  const t0 = Date.now();
  await expect(page.getByText('Post not found')).toBeVisible({ timeout: 3000 });
  expect(Date.now() - t0).toBeLessThan(3000);
});

test('an API error on the post shows the error state', async ({ page }) => {
  await page.route('**/api/posts/*', (route) => route.fulfill({ status: 500, body: 'boom' }));
  await page.goto('/posts');
  await expect(page.locator('main ul > li a').first()).toBeVisible();
  await page.evaluate(() => {
    history.pushState({}, '', '/posts/some-post');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByText("Can't load your data")).toBeVisible({ timeout: 6000 });
});

test('a post already cached does not wait on the network to open', async ({ page }) => {
  await page.goto('/posts');
  await page.locator('main ul > li a').first().click();
  await expect(page.getByRole('region', { name: 'Stats' })).toBeVisible();
  await page.goBack();
  await expect(page.locator('main ul > li a').first()).toBeVisible();
  await page.route('**/api/posts/*', async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.continue();
  });
  const t0 = Date.now();
  await page.locator('main ul > li a').first().click();
  await expect(page.getByRole('region', { name: 'Stats' })).toBeVisible({ timeout: 2000 });
  expect(Date.now() - t0).toBeLessThan(1500);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('navigation is instant: no view transition', async ({ page }) => {
    const count = await countTransitions(page);
    await page.goto('/');
    await page.locator('section[aria-labelledby^="latest-heading"]').getByRole('link', { name: 'Open post' }).click();
    await expect(page.getByTestId('views-over-time')).toBeVisible();
    expect(await count()).toBe(0);
  });
});
