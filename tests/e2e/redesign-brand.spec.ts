import { expect, test } from '@playwright/test';
import { brand } from '../../src/brand/brand';
import assets from '../../src/brand/assets.generated.json' with { type: 'json' };

test('title is Inkling', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(brand.name);
  await expect(page.locator('meta[name=apple-mobile-web-app-title]')).toHaveAttribute('content', brand.name);
});

test('manifest is Inkling', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const res = await request.get(new URL(href!, page.url()).toString());
  const m = await res.json();
  expect(m.name).toBe(brand.name);
  expect(m.short_name).toBe(brand.shortName);
  expect(m.description).toBe(brand.tagline);
  expect(m.theme_color.toLowerCase()).toBe(brand.colours.paper.light.toLowerCase());
  expect(m.background_color.toLowerCase()).toBe(brand.colours.paper.light.toLowerCase());
  expect(m.icons).toContainEqual(expect.objectContaining({ purpose: 'maskable', src: assets.iconMaskable512.slice(1) }));
});

test('favicon is the teal mark', async ({ request }) => {
  const svg = (await (await request.get(assets.favicon)).text()).toLowerCase();
  expect(svg).not.toContain('0a8478');
  expect(svg).toContain(brand.colours.markDrop.slice(1).toLowerCase());
  expect(svg).not.toContain('c13584');
});

test('theme-color metas', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('meta[name=theme-color][media*=light]')).toHaveAttribute('content', brand.colours.paper.light);
  await expect(page.locator('meta[name=theme-color][media*=dark]')).toHaveAttribute('content', brand.colours.paper.dark);
});

test('link preview image tags point at the brand preview', async ({ page }) => {
  await page.goto('/');
  const image = `http://localhost:${process.env.E2E_PORT ?? '8787'}` + assets.preview;
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', image);
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', image);
});
