// Usage: node scripts/perf/growth-ready.mjs <baseURL> [phone|desktop] [runs]
// Home -> Growth tap: ms from the tap to the Growth h1 and to the chart canvas, plus which chunks were fetched after the tap.
import { chromium } from '@playwright/test';
const BASE = process.argv[2] ?? 'http://localhost:8799';
const prof = process.argv[3] ?? 'phone';
const RUNS = Number(process.argv[4] ?? 5);
const P = prof === 'phone'
  ? { viewport: { width: 390, height: 844 }, cpu: 4, net: { latency: 60, downloadThroughput: 20e6 / 8, uploadThroughput: 5e6 / 8 }, mobile: true }
  : { viewport: { width: 1440, height: 900 }, cpu: 1, net: null, mobile: false };
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const browser = await chromium.launch();
const rows = [];
for (let i = 0; i < RUNS; i++) {
  const ctx = await browser.newContext({ viewport: P.viewport, isMobile: P.mobile, hasTouch: P.mobile, deviceScaleFactor: P.mobile ? 3 : 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });
  await cdp.send('Network.enable');
  if (P.net) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...P.net });
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForSelector('.stagger-panel a[href^="/posts/"]');
  await page.waitForTimeout(Number(process.env.IDLE ?? 1500));
  await page.evaluate(() => {
    window.__g = { marks: {}, skel: 0 };
    const t = () => performance.now();
    const mo = new MutationObserver(() => {
      const m = document.querySelector('main');
      if (m && m.querySelector('h1')?.textContent === 'Growth' && !window.__g.marks.h1) window.__g.marks.h1 = t();
      if (m?.querySelector('h1')?.textContent === 'Growth' && m.querySelector('canvas') && !window.__g.marks.canvas) window.__g.marks.canvas = t();
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    window.__g.t0 = () => (window.__g.click = t());
  });
  await page.evaluate(() => { document.addEventListener('pointerdown', () => { window.__g.click = performance.now(); }, { once: true, capture: true }); });
  await page.locator('.pill-tab[href="/growth"], nav a[href="/growth"]').first().click();
  await page.waitForSelector('main:has(h1:text-is("Growth")) canvas', { timeout: 15000 });
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => {
    const g = window.__g, click = g.click;
    const res = performance.getEntriesByType('resource').filter((e) => e.startTime >= click && /\.js|\/api\//.test(e.name)).map((e) => `${e.name.split('/').pop()}@${Math.round(e.startTime - click)}+${Math.round(e.duration)}`);
    return { h1: Math.round(g.marks.h1 - click), canvas: Math.round(g.marks.canvas - click), fetched: res };
  });
  rows.push(r);
  await ctx.close();
}
await browser.close();
console.log(prof, 'h1', med(rows.map((r) => r.h1)), 'canvas', med(rows.map((r) => r.canvas)), 'all h1', rows.map((r) => r.h1).join('/'), 'canvas', rows.map((r) => r.canvas).join('/'));
console.log('js fetched after tap (run 1):', rows[0].fetched.join(' ') || 'none');
