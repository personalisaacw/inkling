// Usage: node scripts/perf/desktop-identical.mjs <baseUrlA> <baseUrlB>
// Screenshots home, posts, growth and post-detail at 1440x900 on two servers (same database, clock pinned) and prints
// the number of differing pixels per screen (any RGBA channel). Both servers must use the same demo database.
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';

const [A, B] = process.argv.slice(2);
const SCREENS = [['home', '/'], ['posts', '/posts'], ['growth', '/growth'], ['post-detail', '/posts/demo-seed-1']];
const browser = await chromium.launch();
async function shoot(base) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { localStorage.setItem('gd-growth-range', 'month'); localStorage.setItem('gd-style-hint-dismissed', '1'); });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-12T20:00:00Z'));
  const out = {};
  for (const [n, u] of SCREENS) {
    await page.goto(base + u, { waitUntil: 'networkidle' });
    await page.waitForTimeout(3000);
    out[n] = PNG.sync.read(await page.screenshot());
  }
  await ctx.close();
  return out;
}
const a = await shoot(A);
const b = await shoot(B);
for (const [n] of SCREENS) {
  let d = 0;
  for (let i = 0; i < a[n].data.length; i += 4) {
    if (a[n].data[i] !== b[n].data[i] || a[n].data[i + 1] !== b[n].data[i + 1] || a[n].data[i + 2] !== b[n].data[i + 2] || a[n].data[i + 3] !== b[n].data[i + 3]) d++;
  }
  console.log(`${n}-1440: ${d} differing pixels`);
}
await browser.close();
