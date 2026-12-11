// Usage: node scripts/perf/frames-shots.mjs <baseURL> <outDir> <label>
// Deterministic frame stills: after each navigation tap, every running animation (entrance, view-transition
// pseudo-elements) is paused and seeked to 0/80/160/240/420 ms, then the page is photographed. Canvases are hidden
// (chart draw-in runs on its own clock and is compared separately).
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:8799';
const OUT = process.argv[3] ?? 'frames-out';
const LABEL = process.argv[4] ?? 'run';
const TIMES = [0, 80, 160, 240, 420];
mkdirSync(OUT, { recursive: true });
const TRACKED = '.stagger-panel a[href^="/posts/"]';
const MOMENTS = {
  toPosts: { start: '/', tap: (p) => p.locator('.pill-tab[href="/posts"], nav a[href="/posts"]').first() },
  openPost: { start: '/posts', tap: (p) => p.locator('main a[href^="/posts/"]').first() },
  openTrackedPostFromHome: { start: '/', tap: (p) => p.locator(TRACKED).first() },
  toGrowth: { start: '/posts', tap: (p) => p.locator('.pill-tab[href="/growth"], nav a[href="/growth"]').first() },
  toHome: { start: '/growth', tap: (p) => p.locator('.pill-tab[href="/"], nav a[href="/"]').first() },
};
const browser = await chromium.launch();
for (const [w, h] of [[390, 844], [1440, 900]].filter(([w]) => !process.env.ONLY_W || String(w) === process.env.ONLY_W)) {
  for (const scheme of ['light', 'dark'].filter((x) => !process.env.ONLY_SCHEME || x === process.env.ONLY_SCHEME)) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500, deviceScaleFactor: w < 500 ? 2 : 1, colorScheme: scheme });
    await ctx.addInitScript(() => localStorage.setItem('gd-growth-range', 'month'));
    for (const [name, m] of Object.entries(MOMENTS).filter(([n]) => !process.env.ONLY_MOMENT || n === process.env.ONLY_MOMENT)) {
      const page = await ctx.newPage();
      await page.goto(BASE + m.start, { waitUntil: 'networkidle' });
      await page.waitForSelector('main a, main canvas');
      await page.waitForTimeout(2000);
      await page.addStyleTag({ content: 'canvas{visibility:hidden!important} .surface-hint{display:none!important} ' + (process.env.EXTRA_CSS ?? '') + '' });
      await m.tap(page).click();
      // Wait for the transition's own animations (they exist only once the destination has rendered), then freeze everything.
      await page.waitForFunction(() => document.getAnimations().some((a) => String(a.effect?.pseudoElement ?? '').startsWith('::view-transition')), null, { timeout: 5000 }).catch(() => {});
      for (const t of TIMES) {
        await page.evaluate((t) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = t; } }, t);
        await page.waitForTimeout(120);
        await page.screenshot({ path: `${OUT}/${LABEL}-${w}-${scheme}-${name}-${String(t).padStart(3, '0')}.png` });
      }
      await page.close();
    }
    await ctx.close();
  }
}
await browser.close();
