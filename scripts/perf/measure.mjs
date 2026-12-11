// Usage: node scripts/perf/measure.mjs <baseURL> <label> [--out file.json]   (env RUNS, default 5)
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT = outIdx >= 0 ? args[outIdx + 1] : null;
if (outIdx >= 0) args.splice(outIdx, 2);
const BASE = args[0] ?? 'http://localhost:8799';
const LABEL = args[1] ?? 'run';
// Tracking list on Home (TrackingPosts renders a .stagger-panel of hero cards linking to /posts/:id).
// Destination-only readiness markers. Each exists only on its own page, so it cannot already be true on the origin.
const READY = {
  posts: { path: /^\/posts$/, sel: 'main ul.stagger a[href^="/posts/"]' },
  // Month is the demo's default range. Home's cached week chart can show first (and be swapped), so wait for the
  // Month chart with its own data (aria-busy is true while the previous range is still shown).
  growth: { path: /^\/growth$/, sel: 'main:has(h1:text-is("Growth")):has(button[aria-pressed="true"]:text-is("Month")) section[aria-label="Followers over time"][aria-busy="false"] canvas' },
  home: { path: /^\/$/, sel: 'main:has(h1:text-is("Home")) .stagger-panel a[href^="/posts/"]' },
  post: { path: /^\/posts\/[^/]+$/, sel: 'main [role="tabpanel"] canvas' },
};
async function waitReady(page, r) {
  await page.waitForFunction((src) => new RegExp(src).test(location.pathname), r.path.source, { timeout: 15000 });
  await page.waitForSelector(r.sel, { timeout: 15000 });
}
const TRACKED_LINK = '.stagger-panel a[href^="/posts/"]';
const RUNS = Number(process.env.RUNS ?? 5);

const PROFILES = {
  phone: { viewport: { width: 390, height: 844 }, cpu: 4, net: { latency: 60, downloadThroughput: (20e6) / 8, uploadThroughput: (5e6) / 8 }, mobile: true },
  desktop: { viewport: { width: 1440, height: 900 }, cpu: 1, net: null, mobile: false },
};

const INIT = () => {
  window.__lt = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push({ s: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: true });
  window.__loaf = [];
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        const sc = [...(e.scripts ?? [])].sort((a, b) => b.duration - a.duration)[0];
        window.__loaf.push({ duration: Math.round(e.duration), sourceURL: sc?.sourceURL ?? '', sourceFunctionName: sc?.sourceFunctionName ?? '', invoker: sc?.invoker ?? '' });
      }
    }).observe({ type: 'long-animation-frame', buffered: true });
  } catch {}
  window.__lcp = 0;
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
};

async function setup(ctx, page, p) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
  await cdp.send('Network.enable');
  if (p.net) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...p.net });
  return cdp;
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

async function loadOnce(browser, p, warm) {
  const ctx = await browser.newContext({ viewport: p.viewport, isMobile: p.mobile, hasTouch: p.mobile, deviceScaleFactor: p.mobile ? 3 : 1, serviceWorkers: 'allow' });
  const page = await ctx.newPage();
  await page.addInitScript(INIT);
  const cdp = await setup(ctx, page, p);
  if (warm) {
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
  } else {
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  }
  let bytes = 0;
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
  const t0 = Date.now();
  await page.goto(BASE + '/', { waitUntil: 'commit' });
  // "Usable": first tracking post card rendered (an anchor to a post).
  await page.waitForSelector(TRACKED_LINK, { timeout: 30000 });
  const usable = Date.now() - t0;
  await page.waitForTimeout(1200);
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
    const tbt = window.__lt.reduce((a, t) => a + Math.max(0, t.d - 50), 0);
    return { fcp, lcp: window.__lcp, tbt, longest: Math.max(0, ...window.__lt.map((t) => t.d)), domInteractive: nav?.domInteractive };
  });
  await ctx.close();
  return { usable, bytes, ...m };
}

async function frames(page, fn) {
  await page.evaluate(() => {
    window.__f = []; window.__lt = []; window.__loaf = [];
    let last = performance.now();
    // One loop per moment: a loop left over from the previous moment would push every frame twice and inflate `janky`.
    const gen = (window.__gen = (window.__gen ?? 0) + 1);
    const loop = (t) => { if (gen !== window.__gen) return; window.__f.push(t - last); last = t; if (window.__fon) requestAnimationFrame(loop); };
    window.__fon = true; requestAnimationFrame(loop);
  });
  await fn();
  return page.evaluate(() => {
    window.__fon = false;
    const f = window.__f.slice(1);
    const janky = f.filter((d) => d > 25).length;
    const worst = Math.max(0, ...f);
    const tbt = window.__lt.reduce((a, t) => a + Math.max(0, t.d - 50), 0);
    const loaf = [...window.__loaf].sort((a, b) => b.duration - a.duration).slice(0, 3);
    return { frames: f.length, janky, worst: Math.round(worst), tbt: Math.round(tbt), loaf };
  });
}

async function interactions(browser, p) {
  const ctx = await browser.newContext({ viewport: p.viewport, isMobile: p.mobile, hasTouch: p.mobile, deviceScaleFactor: p.mobile ? 3 : 1 });
  const page = await ctx.newPage();
  await page.addInitScript(INIT);
  await setup(ctx, page, p);
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForSelector(TRACKED_LINK);
  await page.waitForTimeout(1500);
  const out = {};
  const nav = async (name, href, r) => {
    const t0 = Date.now();
    const fr = await frames(page, async () => {
      await page.locator(`.pill-tab[href="${href}"], nav a[href="${href}"]`).first().click();
      await waitReady(page, r);
      await page.waitForTimeout(900);
    });
    out[name] = { ms: Date.now() - t0 - 900, ...fr };
  };
  await nav('toPosts', '/posts', READY.posts);
  // Open the first post.
  {
    const t0 = Date.now();
    const fr = await frames(page, async () => {
      await page.locator('main a[href^="/posts/"]').first().click();
      await waitReady(page, READY.post);
      await page.waitForTimeout(1200);
    });
    out.openPost = { ms: Date.now() - t0 - 1200, ...fr };
  }
  await nav('toGrowth', '/growth', READY.growth);
  await nav('toHome', '/', READY.home);
  await nav('toPosts2', '/posts', READY.posts);
  out.scrollPosts = await frames(page, async () => {
    for (let i = 0; i < 20; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(50); }
    for (let i = 0; i < 20; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(50); }
    await page.waitForTimeout(300);
  });
  await ctx.close();
  // Fresh context: Home loaded and idle, then tap the first tracked post.
  {
    const c2 = await browser.newContext({ viewport: p.viewport, isMobile: p.mobile, hasTouch: p.mobile, deviceScaleFactor: p.mobile ? 3 : 1 });
    const pg = await c2.newPage();
    await pg.addInitScript(INIT);
    await setup(c2, pg, p);
    await pg.goto(BASE + '/', { waitUntil: 'networkidle' });
    await pg.waitForSelector(TRACKED_LINK);
    await pg.waitForTimeout(2000);
    const t0 = Date.now();
    const fr = await frames(pg, async () => {
      await pg.locator(TRACKED_LINK).first().click();
      await waitReady(pg, READY.post);
      await pg.waitForTimeout(1200);
    });
    out.openTrackedPostFromHome = { ms: Date.now() - t0 - 1200, ...fr };
    await c2.close();
  }
  return out;
}

const MOMENTS = ['toPosts', 'openPost', 'toGrowth', 'toHome', 'toPosts2', 'openTrackedPostFromHome', 'scrollPosts'];
function medianInteractions(runs) {
  const out = {};
  for (const m of MOMENTS) {
    const rows = runs.map((r) => r[m]);
    const o = {};
    for (const k of Object.keys(rows[0])) {
      if (k === 'loaf') continue;
      o[k] = Math.round(median(rows.map((r) => r[k] ?? 0)));
    }
    // loaf from the run whose worst frame is the median-worst one
    const byWorst = [...rows].sort((a, b) => a.worst - b.worst);
    o.loaf = byWorst[Math.floor(byWorst.length / 2)].loaf;
    out[m] = o;
  }
  return out;
}

const browser = await chromium.launch();
const result = { label: LABEL };
for (const [name, p] of Object.entries(PROFILES)) {
  for (const warm of [false, true]) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await loadOnce(browser, p, warm));
    const keys = Object.keys(runs[0]);
    result[`${name}-${warm ? 'warm' : 'cold'}`] = Object.fromEntries(keys.map((k) => [k, Math.round(median(runs.map((r) => r[k] ?? 0)))]));
  }
  const iruns = [];
  for (let i = 0; i < RUNS; i++) iruns.push(await interactions(browser, p));
  result[`${name}-interactions`] = medianInteractions(iruns);
}
await browser.close();
const json = JSON.stringify(result, null, 1);
if (OUT) writeFileSync(OUT, json + '\n');
console.log(json);
