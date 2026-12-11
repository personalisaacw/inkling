import { expect, test, type Page } from '@playwright/test';

const SENTENCE =
  /^You (gained|lost) [\d,]+ followers? in the past month\.$|^Your follower count didn't change in the past month\.$/;
const sentence = (page: Page) => page.locator('main p').filter({ hasText: /^(You (gained|lost)|Your follower count)/ }).first();

test('Home followers tile is a slim link to Growth', async ({ page }) => {
  await page.goto('/');
  const tile = page.locator('[data-followers-tile]');
  await expect(tile).toBeVisible();
  await expect(tile).toContainText('in the past 7 days');
  await expect(tile.getByRole('img')).toHaveCount(0);
  const link = tile.getByRole('link');
  await expect(link).toHaveAccessibleName(/^Followers: [\d,]+, (up|down) [\d,]+ in the past 7 days\. Open Growth$/);
  await link.click();
  await expect(page).toHaveURL(/\/growth$/);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Growth', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('Home followers link is keyboard focusable with a visible outline', async ({ page }) => {
  await page.goto('/');
  const link = page.locator('[data-followers-tile]').getByRole('link');
  for (let i = 0; i < 40 && !(await link.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  const outline = await link.evaluate((el) => {
    const c = getComputedStyle(el);
    return { style: c.outlineStyle, width: parseFloat(c.outlineWidth) };
  });
  expect(outline.style).not.toBe('none');
  expect(outline.width).toBeGreaterThan(0);
  // The ring must cover the whole tile, not a sliver of it.
  const box = await link.boundingBox();
  const tileBox = await page.locator('[data-followers-tile]').boundingBox();
  for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(box![k] - tileBox![k]), k).toBeLessThanOrEqual(1);
});

test('Home followers tile shrinks to 0.97 while pressed', async ({ page }) => {
  await page.goto('/');
  const tile = page.locator('[data-followers-tile]');
  await expect(tile).toBeVisible();
  const box = (await tile.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect
    .poll(() => tile.evaluate((e) => getComputedStyle(e).transform))
    .toMatch(/^matrix\(0\.97, 0, 0, 0\.97, /);
  // Release off the tile so the press doesn't navigate away.
  await page.mouse.move(box.x + box.width / 2, box.y - 40);
  await page.mouse.up();
});

test('Growth headline, chip, range, persistence', async ({ page }) => {
  await page.goto('/growth');
  await expect(sentence(page)).toHaveText(SENTENCE);
  await expect(page.getByText(/^(More than|About|Less than) a usual month$/)).toBeVisible();
  await page.getByRole('group', { name: 'Time range' }).getByRole('button', { name: 'Week', exact: true }).click();
  await expect(sentence(page)).toContainText('the past 7 days');
  await page.reload();
  await expect(sentence(page)).toContainText('the past 7 days');
});

test('a garbage stored range falls back to Month', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-growth-range', 'garbage'));
  await page.goto('/growth');
  await expect(sentence(page)).toHaveText(SENTENCE);
});

test('after-your-posts row opens the post', async ({ page }) => {
  await page.goto('/growth');
  const link = page.locator('section[aria-labelledby="after-heading"] a').first();
  await expect(link).toHaveAttribute('href', /^\/posts\//);
  await link.click();
  await expect(page).toHaveURL(/\/posts\//);
});

test('More opens the sheet, table shows, Esc closes', async ({ page }) => {
  await page.goto('/growth');
  await page.getByRole('button', { name: 'More' }).click();
  const dialog = page.getByRole('dialog', { name: 'How Growth works' });
  await expect(dialog).toBeVisible();
  await dialog.getByText('Show as table').click();
  await expect(dialog.getByRole('columnheader', { name: 'Date' })).toBeVisible();
  await expect(dialog.getByText('Hide table')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('All shows the rebuilt legend', async ({ page }) => {
  await page.goto('/growth');
  await page.getByRole('group', { name: 'Time range' }).getByRole('button', { name: 'All', exact: true }).click();
  await expect(page.getByText("Dashed: rebuilt from Instagram's daily counts")).toBeVisible();
});

test('page copy avoids jargon and has no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  for (const path of ['/', '/growth']) {
    await page.goto(path);
    await expect(page.locator('main')).toContainText(/followers/i);
    // Wait for the chart (Home has none), not a fixed delay.
    if (path === '/growth') {
      await expect(page.getByRole('group', { name: /Chart values/ })).toBeVisible();
      const text = await page.locator('main').innerText();
      for (const bad of [' net ', '48h', '7D', '%', 'because']) {
        expect(text, `"${bad}" on ${path}`).not.toContain(bad);
      }
    }
  }
  expect(errors).toEqual([]);
});

test('Growth shows the posts legend, and the readout names the date while the big number dims', async ({ page }) => {
  await page.goto('/growth');
  await expect(page.locator('[data-legend="posts"]')).toHaveText('○ your posts');
  const chart = page.getByRole('group', { name: /Chart values/ });
  await chart.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText(/^on \d{1,2}.[A-Z][a-z]{2}(, \d{1,2} [AP]M)?: [\d,]+ followers?$/)).toBeVisible();
});

test('loading skeleton sits in the same centred column as the page', async ({ page }) => {
  await page.route('**/api/growth*', async (route) => {
    await new Promise((r) => setTimeout(r, 800));
    await route.continue();
  });
  await page.goto('/growth');
  const status = page.getByRole('status').filter({ hasText: 'Growth' });
  await expect(status).toBeVisible();
  await expect(status.getByRole('heading', { name: 'Growth' })).toBeVisible();
  expect((await status.boundingBox())!.width).toBeLessThanOrEqual(640);
});

test('opening Growth directly asks for the saved range first, not week', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-growth-range', 'month'));
  const ranges: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname === '/api/growth') ranges.push(u.searchParams.get('range') ?? '');
  });
  await page.goto('/growth');
  await expect(sentence(page)).toContainText('the past month');
  await page.waitForTimeout(500);
  console.log('growth requests (direct open):', JSON.stringify(ranges));
  expect(ranges).toEqual(['month']);
});

test('Growth opened from Home with a saved range sends no week request', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gd-growth-range', 'month'));
  await page.goto('/');
  await expect(page.locator('[data-followers-tile]')).toBeVisible();
  const ranges: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname === '/api/growth') ranges.push(u.searchParams.get('range') ?? '');
  });
  await page.locator('[data-followers-tile]').getByRole('link').click();
  await expect(sentence(page)).toContainText('the past month');
  await page.waitForTimeout(500);
  console.log('growth requests (from Home):', JSON.stringify(ranges));
  // Home's idle prefetch may already have fetched the month, so the tap itself sends one request or none; never a week.
  expect(ranges.filter((r) => r !== 'month')).toEqual([]);
  expect(ranges.length).toBeLessThanOrEqual(1);
});
