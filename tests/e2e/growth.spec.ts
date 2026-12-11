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
  await tile.getByRole('link', { name: /Open Growth$/ }).click();
  await expect(page).toHaveURL(/\/growth$/);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Growth', exact: true })).toHaveAttribute('aria-current', 'page');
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
    await page.waitForTimeout(400);
    const text = await page.locator('main').innerText();
    for (const bad of [' net ', '48h', '7D', '%', 'because']) {
      if (path === '/growth') expect(text, `"${bad}" on ${path}`).not.toContain(bad);
    }
  }
  expect(errors).toEqual([]);
});
