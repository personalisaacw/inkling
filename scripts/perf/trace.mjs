// Usage: node scripts/perf/trace.mjs <baseURL> <moment>   Phone profile; prints per-moment main-thread breakdown from a CDP trace.
import { chromium } from '@playwright/test';
const BASE = process.argv[2] ?? 'http://localhost:8799';
const WANT = process.argv[3] ?? 'all';
const p = { viewport: { width: 390, height: 844 } };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: p.viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
if (process.env.INJECT) await page.addInitScript((css) => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); }); }, process.env.INJECT);
if (process.env.NOVT) await page.addInitScript(() => { Document.prototype.startViewTransition = undefined; });
if (process.env.NOCHART) await page.addInitScript(() => { window.__NOCHART = true; });
await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await page.waitForSelector('.stagger-panel a[href^="/posts/"]');
await page.waitForTimeout(1500);
const TRACK = '.stagger-panel a[href^="/posts/"]';
async function traced(name, act) {
  const events = [];
  cdp.removeAllListeners('Tracing.dataCollected');
  cdp.on('Tracing.dataCollected', (d) => events.push(...d.value));
  await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'cc', 'viz', 'v8', 'blink.animations', 'disabled-by-default-v8.gc'], recordMode: 'recordAsMuchAsPossible' } });
  await page.evaluate(() => { window.__f = []; let last = performance.now(); const loop = (t) => { window.__f.push([t, t - last]); last = t; if (window.__fon) requestAnimationFrame(loop); }; window.__fon = true; requestAnimationFrame(loop); });
  await act();
  const f = await page.evaluate(() => { window.__fon = false; return window.__f.slice(1); });
  await new Promise((r) => { cdp.once('Tracing.tracingComplete', r); cdp.send('Tracing.end'); });
  // renderer main thread = thread with RunTask events and CrRendererMain
  const mainTid = events.find((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain');
  const pid = mainTid.pid, tid = mainTid.tid;
  const tasks = events.filter((e) => e.pid === pid && e.tid === tid && e.ph === 'X' && e.dur);
  const run = tasks.filter((e) => e.name === 'RunTask' && e.dur > 12000).sort((a, b) => a.ts - b.ts).slice(0, 8);
  console.log(`\n== ${name}: frames>25ms ${f.filter((x) => x[1] > 25).length}, worst ${Math.round(Math.max(...f.map((x) => x[1])))}`);
  for (const t of run) {
    const inside = tasks.filter((e) => e !== t && e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur);
    const sum = {};
    for (const e of inside) { if (['UpdateLayoutTree', 'Layout', 'PrePaint', 'Paint', 'Layerize', 'Commit', 'FunctionCall', 'EvaluateScript', 'v8.run', 'v8.compile', 'v8.callFunction', 'V8.ScriptCompiler', 'ScheduleStyleRecalculation', 'EvaluateScript', 'v8.parseOnBackground', 'HitTest', 'IntersectionObserverController::computeIntersections', 'ResourceFinishReceived', 'Decode Image', 'FireAnimationFrame', 'TimerFire', 'EventDispatch', 'ParseHTML', 'MinorGC', 'MajorGC', 'V8.GC_MC_BACKGROUND_MARKING'].includes(e.name)) sum[e.name] = (sum[e.name] ?? 0) + e.dur / 1000; }
    // top nested children by name excluding RunTask
    console.log(`  RunTask ${Math.round(t.dur / 1000)}ms:`, Object.entries(sum).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '));
    const top = {}; for (const e of inside) top[e.name] = (top[e.name] ?? 0) + e.dur / 1000; console.log('   all:', Object.entries(top).filter(([k,v]) => v > 1.5 && k !== 'RunTask').sort((a,b)=>b[1]-a[1]).slice(0,22).map(([k,v]) => `${k} ${Math.round(v)}`).join(', '));
    const fn = inside.filter((e) => e.name === 'FunctionCall' || e.name === 'EventDispatch' || e.name === 'FireAnimationFrame' || e.name === 'v8.callFunction').sort((a, b) => b.dur - a.dur).slice(0, 3);
    for (const e of fn) console.log(`    ${e.name} ${Math.round(e.dur / 1000)}ms ${e.args?.data?.functionName ?? e.args?.data?.type ?? ''}`);
  }
  const names = {};
  for (const e of events) if (e.ph === 'X' && e.dur && (e.name.startsWith('Raster') || e.name === 'Decode Image' || e.name === 'GPUTask' || e.name==='ImageDecodeTask')) names[e.name] = (names[e.name] ?? 0) + e.dur / 1000;
  console.log('  raster/gpu totals (all threads, ms):', Object.entries(names).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '));
}
const nav = (href, sel) => async () => { if (process.env.JSCLICK) await page.locator(`.pill-tab[href="${href}"], nav a[href="${href}"]`).first().evaluate((e) => e.click()); else await page.locator(`.pill-tab[href="${href}"], nav a[href="${href}"]`).first().click(); await page.waitForSelector(sel); await page.waitForTimeout(900); };
const moments = {
  toPosts: nav('/posts', 'main ul.stagger a[href^="/posts/"]'),
  openPost: async () => { if (process.env.JSCLICK) await page.locator('main a[href^="/posts/"]').first().evaluate((e) => e.click()); else await page.locator('main a[href^="/posts/"]').first().click(); await page.waitForSelector(process.env.NOCHART ? 'main [role="tabpanel"]' : 'main [role="tabpanel"] canvas'); await page.waitForTimeout(1200); },
  toGrowth: nav('/growth', 'main:has(h1:text-is("Growth"))' + (process.env.NOCHART ? '' : ' canvas')),
  toHome: nav('/', 'main:has(h1:text-is("Home")) .stagger-panel a[href^="/posts/"]'),
  toPosts2: nav('/posts', 'main ul.stagger a[href^="/posts/"]'),
};
for (const [k, fn] of Object.entries(moments)) if (WANT === 'all' || WANT === k) await traced(k, fn);
await browser.close();
