// Usage: node scripts/perf/screens.mjs <baseURL> <outDir>
// Screens: home, posts, post (first tracked), growth-month; 1440 and 390 wide; light and dark.
// Plus home-mid (150 ms after navigation start) at 390, light and dark.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:8799';
const OUT = process.argv[3] ?? 'screens-out';
mkdirSync(OUT, { recursive: true });

const SIZES = [[1440, 900], [390, 844]];
const SCHEMES = ['light', 'dark'];
const TRACKED_LINK = '.stagger-panel a[href^="/posts/"]';

const browser = await chromium.launch();
for (const [w, h] of SIZES) {
  for (const scheme of SCHEMES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500, deviceScaleFactor: w < 500 ? 3 : 1, colorScheme: scheme });
    await ctx.addInitScript(() => localStorage.setItem('gd-growth-range', 'month'));
    const page = await ctx.newPage();
    await page.emulateMedia({ colorScheme: scheme });
    const shot = (name) => page.screenshot({ path: `${OUT}/${name}-${w}-${scheme}.png` });
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    await page.waitForSelector(TRACKED_LINK);
    const postHref = await page.locator(TRACKED_LINK).first().getAttribute('href');
    await page.waitForTimeout(1500);
    await shot('home');
    await page.goto(BASE + '/posts', { waitUntil: 'networkidle' });
    await page.waitForSelector('main a[href^="/posts/"]');
    await page.waitForTimeout(1500);
    await shot('posts');
    await page.goto(BASE + postHref, { waitUntil: 'networkidle' });
    await page.waitForSelector('main canvas');
    await page.waitForTimeout(1500);
    await shot('post');
    await page.goto(BASE + '/growth', { waitUntil: 'networkidle' });
    await page.waitForSelector('main canvas');
    await page.waitForTimeout(1500);
    await shot('growth-month');
    if (w === 390) {
      const p2 = await ctx.newPage();
      await p2.emulateMedia({ colorScheme: scheme });
      await p2.goto(BASE + '/', { waitUntil: 'commit' });
      await p2.waitForTimeout(150);
      await p2.screenshot({ path: `${OUT}/home-mid-${w}-${scheme}.png` });
    }
    await ctx.close();
  }
}
await browser.close();
