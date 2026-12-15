// Scenario (f) + background work + memory.
//   part 1: load Home under CPU throttle (throttle set before navigation), stay idle IDLE_MS; long tasks, LoAF, requests,
//           React commits, Growth mount time. One traced attempt per throttle (traces/idle-<rate>x.json).
//   part 2: drag Home -> Posts started the moment Home's first tracked card is in the DOM (inside the Growth idle-mount
//           window); frame stats + whether the Growth mount overlapped the gesture.
//   part 3: memory/DOM at 1x after IDLE_MS on Home: swipe layers (touch phone) vs no swipe layers (same viewport, fine
//           pointer: the app's original single-route layout, i.e. what main renders).
// Usage: THROTTLES=1,4,6 ATTEMPTS=5 IDLE_MS=10000 node idle.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium, BASE, CONFIG, newPhone, gesture, safeY, frameStats, median, startTrace, sleep } from './lib.mjs';
import { analyze } from './analyze.mjs';

const DIR = path.dirname(new URL(import.meta.url).pathname);
const OUT = process.env.OUT ?? path.join(DIR, 'results');
const TRACES = path.join(OUT, '..', 'traces');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TRACES, { recursive: true });
const THROTTLES = (process.env.THROTTLES ?? '1,4,6').split(',').map(Number);
const ATTEMPTS = Number(process.env.ATTEMPTS ?? 5);
const IDLE_MS = Number(process.env.IDLE_MS ?? 10000);
const PARTS = (process.env.PARTS ?? '1,2,3').split(',');
const browser = await chromium.launch();
const res = { idle: {}, dragDuringMount: {}, memory: {} };

async function idleAttempt(rate, traced) {
  const { ctx, page, cdp } = await newPhone(browser);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const reqs = [];
  page.on('request', (r) => reqs.push({ t: Date.now(), url: r.url().replace(BASE, ''), type: r.resourceType() }));
  const stop = traced ? await startTrace(cdp) : null;
  const t0 = Date.now();
  await page.goto(BASE + '/');
  await page.waitForSelector(CONFIG.ready.home, { timeout: 30000 });
  const readyWall = Date.now();
  const homeReady = await page.evaluate(() => performance.now());
  await page.evaluate(() => window.__perf.startFrames());
  await sleep(IDLE_MS);
  const r = await page.evaluate(() => ({ ...window.__perf.stopFrames(), growthMountedAt: window.__perf.growthMountedAt, allLong: window.__perf.longtasks, allLoaf: window.__perf.loaf.map((l) => ({ start: l.start, duration: l.duration, scripts: l.scripts.filter((s) => s.duration >= 5) })), allCommits: window.__perf.commits }));
  const events = stop ? await stop() : null;
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await ctx.close();
  const a = {
    homeReadyMs: Math.round(homeReady),
    growthMountedMs: r.growthMountedAt != null ? Math.round(r.growthMountedAt) : null,
    growthAfterReadyMs: r.growthMountedAt != null ? Math.round(r.growthMountedAt - homeReady) : null,
    longTasksAfterReady: r.allLong.filter((l) => l.start >= homeReady).map((l) => ({ at: Math.round(l.start - homeReady), dur: Math.round(l.duration) })),
    longTasksBeforeReady: r.allLong.filter((l) => l.start < homeReady).map((l) => ({ at: Math.round(l.start), dur: Math.round(l.duration) })),
    loafAfterReady: r.allLoaf.filter((l) => l.start >= homeReady).map((l) => ({ at: Math.round(l.start - homeReady), dur: Math.round(l.duration), scripts: l.scripts.map((s) => `${s.invoker} ${s.fn || ''}@${s.url} ${s.duration}ms`) })),
    idleFrames: frameStats(r.frames),
    reactCommitsAfterReady: r.allCommits.filter((c) => c >= homeReady).map((c) => Math.round(c - homeReady)),
    requestsAfterReady: reqs.filter((q) => q.t >= readyWall).map((q) => `${q.t - readyWall}ms ${q.type} ${q.url}`),
    requestsTotal: reqs.length,
  };
  if (events) {
    const file = path.join(TRACES, `idle-${rate}x.json`);
    fs.writeFileSync(file, JSON.stringify({ traceEvents: events }));
    a.trace = { file, longTasks: analyze(events).longTasks };
  }
  return a;
}

async function dragDuringMount(rate) {
  const { ctx, page, cdp } = await newPhone(browser);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.goto(BASE + '/');
  await page.waitForSelector(CONFIG.ready.home, { timeout: 30000 });
  await page.evaluate(() => window.__perf.startFrames());
  const y = await safeY(page, 300);
  const before = await page.evaluate(() => window.__perf.growthMountedAt ?? null);
  const t = await gesture(cdp, { x0: 300, y0: y, dx: -0.6 * 390, ms: 600 });
  let ok = true;
  try {
    await page.waitForFunction(() => location.pathname === '/posts' && window.__perf.marks.some((m) => m[0] === 'movingOff') && !document.querySelector('.swipe-root[data-moving]'), null, { polling: 50, timeout: 20000 });
  } catch {
    ok = false;
  }
  await sleep(300);
  const r = await page.evaluate(() => ({ ...window.__perf.stopFrames(), growthMountedAt: window.__perf.growthMountedAt }));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await ctx.close();
  const ts = r.marks.find((m) => m[0] === 'touchstart')?.[1];
  const te = r.marks.filter((m) => m[0] === 'touchend').pop()?.[1];
  return {
    ok,
    wallMs: t.wallMs,
    growthMountedBeforeGesture: before != null,
    growthMountRelToTouchstart: r.growthMountedAt != null && ts != null ? Math.round(r.growthMountedAt - ts) : null,
    growthMountRelToTouchend: r.growthMountedAt != null && te != null ? Math.round(r.growthMountedAt - te) : null,
    frames: frameStats(r.frames.filter((f) => f >= (ts ?? 0) - 20)),
    marks: Object.fromEntries(r.marks.map((m) => [m[0], Math.round(m[1] - (ts ?? r.t0))])),
    loaf: r.loaf.map((l) => ({ at: Math.round(l.start - (ts ?? 0)), dur: Math.round(l.duration), scripts: l.scripts.filter((s) => s.duration >= 5).map((s) => `${s.invoker} ${s.fn || ''}@${s.url} ${s.duration}ms`) })),
    longtasks: r.longtasks.map((l) => ({ at: Math.round(l.start - (ts ?? 0)), dur: Math.round(l.duration) })),
  };
}

async function memory(touch) {
  const { ctx, page, cdp } = await newPhone(browser, { touch });
  await page.goto(BASE + '/');
  await page.waitForSelector(CONFIG.ready.home, { timeout: 30000 });
  await sleep(IDLE_MS);
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  await sleep(200);
  const heap = await cdp.send('Runtime.getHeapUsage');
  const dom = await cdp.send('Memory.getDOMCounters');
  const info = await page.evaluate(() => ({
    swipe: !!document.querySelector('.swipe-root'),
    nodes: document.getElementsByTagName('*').length,
    canvases: document.querySelectorAll('canvas').length,
    pages: [...document.querySelectorAll('.swipe-page')].map((p) => p.getElementsByTagName('*').length),
  }));
  await ctx.close();
  return { touch, ...info, jsHeapUsedMB: +(heap.usedSize / 1048576).toFixed(2), jsHeapTotalMB: +(heap.totalSize / 1048576).toFixed(2), domNodes: dom.nodes, documents: dom.documents, jsEventListeners: dom.jsEventListeners };
}

if (PARTS.includes('1'))
  for (const rate of THROTTLES) {
    const atts = [];
    for (let i = 0; i < ATTEMPTS; i++) atts.push(await idleAttempt(rate, false));
    atts.push(await idleAttempt(rate, true));
    res.idle[`${rate}x`] = atts;
    const lt = atts.map((a) => a.longTasksAfterReady.length);
    console.log(`idle ${rate}x: homeReady ${median(atts.map((a) => a.homeReadyMs))} growthAfterReady ${atts.map((a) => a.growthAfterReadyMs).join('/')} longTasksAfterReady ${lt.join('/')} worst ${Math.max(0, ...atts.flatMap((a) => a.longTasksAfterReady.map((l) => l.dur)))} reactCommits ${atts.map((a) => a.reactCommitsAfterReady.length).join('/')} reqs ${atts.map((a) => a.requestsAfterReady.length).join('/')}`);
  }
if (PARTS.includes('2'))
  for (const rate of THROTTLES) {
    const atts = [];
    for (let i = 0; i < ATTEMPTS; i++) atts.push(await dragDuringMount(rate));
    res.dragDuringMount[`${rate}x`] = atts;
    console.log(`dragDuringMount ${rate}x: worst ${atts.map((a) => a.frames.worst).join('/')} >25 ${atts.map((a) => a.frames.over25).join('/')} mountRelTouchstart ${atts.map((a) => a.growthMountRelToTouchstart).join('/')} mountedBefore ${atts.map((a) => a.growthMountedBeforeGesture).join('/')} ok ${atts.map((a) => a.ok).join('/')}`);
  }
if (PARTS.includes('3')) {
  for (const touch of [true, false]) {
    const ms = [];
    for (let i = 0; i < 3; i++) ms.push(await memory(touch));
    res.memory[touch ? 'swipe' : 'noSwipe'] = ms;
    console.log(`memory ${touch ? 'swipe' : 'noSwipe'}: heap ${ms.map((m) => m.jsHeapUsedMB).join('/')} MB, domNodes ${ms.map((m) => m.domNodes).join('/')}, elements ${ms.map((m) => m.nodes).join('/')}, canvases ${ms[0].canvases}, pages ${JSON.stringify(ms[0].pages)}, listeners ${ms.map((m) => m.jsEventListeners).join('/')}`);
  }
}
fs.writeFileSync(path.join(OUT, `idle-${PARTS.join('')}.json`), JSON.stringify(res, null, 1));
await browser.close();
