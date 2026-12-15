// Usage: node scripts/perf/chart-start.mjs <baseURL>
// Phone profile (390x844, 4x CPU). For a chart on a screen you just arrived at: ms from the tap until its canvas exists,
// until the first ink is on it, and how much of its width is drawn every ~100 ms (a draw-in climbs; a finished chart jumps).
// "homeBelow": Home reopened with several tracked posts, scrolled to the last card at once.
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:8799';
const WATCH = (sel, first = false) => `
  window.__t0 = performance.now(); window.__tl = []; window.__first = {};
  const cov = (c) => { try { const w = c.width, h = c.height; const d = c.getContext('2d').getImageData(0, 0, w, h).data; let cols = 0; const N = 40; for (let i = 0; i < N; i++) { const x = Math.floor((i + 0.5) * w / N); let ink = false; for (let y = 0; y < h && !ink; y += 4) if (d[(y * w + x) * 4 + 3] > 20) ink = true; if (ink) cols++; } return cols / N; } catch { return -1; } };
  let lastSample = 0;
  const loop = (t) => { const c = [...document.querySelectorAll(${JSON.stringify(sel)})].at(${first ? 0 : -1});
    if (c && window.__first.canvas === undefined) window.__first.canvas = Math.round(t - window.__t0);
    if (c && t - lastSample > 90) { lastSample = t; const v = cov(c); if (v > 0 && window.__first.ink === undefined) window.__first.ink = Math.round(t - window.__t0); window.__tl.push(Math.round(v * 100)); }
    if (t - window.__t0 < 1800) requestAnimationFrame(loop); };
  requestAnimationFrame(loop);`;

const browser = await chromium.launch();
async function fresh() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  return { ctx, page, cdp };
}
async function run(name, setup, act, sel, late = false, first = false) {
  const rows = [];
  for (let i = 0; i < 3; i++) {
    const { ctx, page, cdp } = await fresh();
    await setup(page);
    await page.waitForTimeout(1500);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    if (!late) await page.evaluate(WATCH(sel, first));
    await act(page, () => page.evaluate(WATCH(sel, first)));
    await page.waitForTimeout(2200);
    rows.push(await page.evaluate(() => ({ canvas: window.__first.canvas, ink: window.__first.ink, coverage: window.__tl.join(' ') })));
    await ctx.close();
  }
  console.log(`## ${name}`);
  rows.forEach((r) => console.log(`canvas ${r.canvas} ms, first ink ${r.ink} ms, coverage% every ~100ms: ${r.coverage}`));
}
const TRACKED = '.stagger-panel a[href^="/posts/"]';
await run('openPost (post chart)', async (p) => { await p.goto(BASE + '/posts', { waitUntil: 'networkidle' }); }, (p) => p.locator('main a[href="/posts/demo-seed-1"]').first().click(), 'main [role="tabpanel"] canvas');
await run('openPost (first chart on the page, on screen)', async (p) => { await p.goto(BASE + '/posts', { waitUntil: 'networkidle' }); }, (p) => p.locator('main a[href="/posts/demo-seed-1"]').first().click(), 'main [role="tabpanel"] canvas', false, true);
await run('openPostScrolled (tap, 150 ms later scroll the post chart on screen; time counted from the scroll)', async (p) => { await p.goto(BASE + '/posts', { waitUntil: 'networkidle' }); },
  async (p, watch) => { await p.locator('main a[href="/posts/demo-seed-1"]').first().click(); await p.waitForTimeout(150); await watch(); await p.evaluate(() => window.scrollTo(0, 700)); },
  'main [role="tabpanel"] canvas', true, true);
await run('toGrowth (growth chart)', async (p) => { await p.goto(BASE + '/', { waitUntil: 'networkidle' }); }, (p) => p.locator('.pill-tab[href="/growth"], nav a[href="/growth"]').first().click(), 'main canvas');
await run('homeBelow (last tracked card, scrolled to at once on reopen)', async (p) => {
  await p.goto(BASE + '/', { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
}, async (p, watch) => { await p.reload({ waitUntil: 'commit' }); await p.waitForSelector(TRACKED); await watch(); await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); }, '.stagger-panel canvas', true);
await browser.close();
