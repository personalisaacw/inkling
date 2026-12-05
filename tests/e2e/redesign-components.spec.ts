import { expect, test, type Page } from '@playwright/test';

async function heroValue(page: Page) {
  await page.goto('/');
  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: /^(Live|Latest post)/ }) });
  const value = section.locator('.metric').first();
  await expect(value).toBeVisible();
  const exact = await page.evaluate(async () => {
    const r = await fetch('/api/posts');
    const b = await r.json();
    const items = Array.isArray(b) ? b : (b.items ?? b.posts);
    return items[0].latest.views as number;
  });
  return { value, expected: new Intl.NumberFormat('en-US').format(exact) };
}

test('metric tooltip', async ({ page }) => {
  const logs: string[] = [];
  page.on('console', (m) => (m.type() === 'warning' || m.type() === 'error') && logs.push(m.text()));
  const { value, expected } = await heroValue(page);
  await expect(value).not.toHaveAttribute('aria-describedby', /.+/);
  await value.hover();
  await page.waitForTimeout(200);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(page.getByRole('tooltip')).toBeVisible({ timeout: 1000 });
  await expect(page.getByRole('tooltip')).toHaveText(expected);
  const tipId = await page.getByRole('tooltip').getAttribute('id');
  await expect(value).toHaveAttribute('aria-describedby', tipId!);
  expect(await page.evaluate(() => document.querySelector('[role=tooltip]')!.parentElement === document.body)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  expect(logs).toEqual([]);
});

test('metric tooltip opens on keyboard focus at once and hides on blur', async ({ page }) => {
  const logs: string[] = [];
  page.on('console', (m) => (m.type() === 'warning' || m.type() === 'error') && logs.push(m.text()));
  const { value, expected } = await heroValue(page);
  await value.focus();
  await expect(page.getByRole('tooltip')).toBeVisible({ timeout: 300 });
  await expect(page.getByRole('tooltip')).toHaveText(expected);
  const tipId = await page.getByRole('tooltip').getAttribute('id');
  expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-describedby'))).toBe(tipId);
  await value.blur();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  expect(logs).toEqual([]);
});
