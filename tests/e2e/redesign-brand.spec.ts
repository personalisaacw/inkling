import { expect, test } from '@playwright/test';

test('title is Inkling', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Inkling');
  await expect(page.locator('meta[name=apple-mobile-web-app-title]')).toHaveAttribute('content', 'Inkling');
});

test('manifest is Inkling', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const res = await request.get(new URL(href!, page.url()).toString());
  const m = await res.json();
  expect(m.name).toBe('Inkling');
  expect(m.short_name).toBe('Inkling');
  expect(m.description).toBe('Know in the first hour whether a post is taking off.');
  expect(m.theme_color.toLowerCase()).toBe('#f5f7fa');
  expect(m.background_color.toLowerCase()).toBe('#f5f7fa');
  expect(m.icons).toContainEqual(expect.objectContaining({ purpose: 'maskable', src: 'icons/icon-maskable-512.png' }));
});

test('favicon is the teal mark', async ({ request }) => {
  const svg = (await (await request.get('/icons/favicon.svg')).text()).toLowerCase();
  expect(svg).not.toContain('0a8478');
  expect(svg).toContain('2dd4bf');
  expect(svg).not.toContain('c13584');
});

test('theme-color metas', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('meta[name=theme-color][media*=light]')).toHaveAttribute('content', '#F5F7FA');
  await expect(page.locator('meta[name=theme-color][media*=dark]')).toHaveAttribute('content', '#0B101B');
});
