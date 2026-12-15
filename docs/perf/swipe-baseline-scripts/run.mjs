// Swipe-navigation gesture benchmark. Phone profile, CDP touch input, CPU throttling.
// Usage:
//   node run.mjs                                  all scenarios a-e, throttles 1,4,6, 5 attempts, 1 traced attempt each
//   SCEN=a,d THROTTLES=4 ATTEMPTS=3 TRACE=0 node run.mjs
//   BASE=http://localhost:8799 OUT=./results node run.mjs
// Scenario (f) and background/memory live in idle.mjs; layer snapshots in layers.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { chromium, BASE, CONFIG, newPhone, gesture, safeY, frameStats, median, startTrace, sleep } from './lib.mjs';
import { analyze } from './analyze.mjs';

const OUT = process.env.OUT ?? path.join(path.dirname(new URL(import.meta.url).pathname), 'results');
const TRACES = path.join(OUT, '..', 'traces');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TRACES, { recursive: true });
const THROTTLES = (process.env.THROTTLES ?? '1,4,6').split(',').map(Number);
const ATTEMPTS = Number(process.env.ATTEMPTS ?? 5);
const TRACE = process.env.TRACE !== '0';
const W = 390;
const R = CONFIG.ready;

export const SCENARIOS = {
  a: {
    name: 'Home -> Posts, slow drag 60%, release (commit)',
    url: '/',
    ready: [R.home],
    end: '/posts',
    g: async (page) => ({ x0: 300, y0: await safeY(page, 300), dx: -0.6 * W, ms: 600 }),
  },
  b: {
    name: 'Posts -> Growth, fast flick (commit; Growth charts incoming)',
    url: '/posts',
    ready: [R.posts],
    end: '/growth',
    g: async (page) => ({ x0: 300, y0: await safeY(page, 300), dx: -130, ms: 100 }),
  },
  c: {
    name: 'Growth -> Posts, drag 30% and cancel',
    url: '/growth',
    ready: ['.swipe-page[data-vis] canvas'],
    end: '/growth',
    g: async (page) => ({ x0: 90, y0: await safeY(page, 90), dx: 0.3 * W, ms: 400, holdMs: 120 }),
  },
  d: {
    name: 'Post detail edge back-swipe to /posts (commit)',
    url: `/posts/${CONFIG.postId}`,
    ready: [R.post],
    end: '/posts',
    g: async (page) => ({ x0: 6, y0: await safeY(page, 30), dx: 0.6 * W, ms: 300 }),
  },
  e: {
    name: 'Post detail edge back-swipe, cancel (25%)',
    url: `/posts/${CONFIG.postId}`,
    ready: [R.post],
    end: `/posts/${CONFIG.postId}`,
    g: async (page) => ({ x0: 6, y0: await safeY(page, 30), dx: 0.25 * W, ms: 350, holdMs: 120 }),
  },
};

async function prepare(page, sc) {
  await page.goto(BASE + sc.url);
  for (const s of sc.ready) await page.waitForSelector(s, { timeout: 20000 });
  // Growth mounts at idle in the prototype; wait for it so every attempt starts from the same state.
  await page.waitForSelector(R.growthMounted, { state: 'attached', timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
}

async function attempt(page, cdp, sc, rate, traced) {
  await prepare(page, sc);
  const g = await sc.g(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const stop = traced ? await startTrace(cdp) : null;
  await page.evaluate(() => window.__perf.startFrames());
  const timing = await gesture(cdp, g);
  let ok = true;
  try {
    await page.waitForFunction(
      ({ end, moving }) => window.__perf.marks.some((m) => m[0] === 'movingOff') && location.pathname === end && !document.querySelector(moving),
      { end: sc.end, moving: CONFIG.movingSelector },
      { polling: 50, timeout: 15000 },
    );
  } catch {
    ok = false;
  }
  await sleep(300);
  const r = await page.evaluate(() => window.__perf.stopFrames());
  const events = stop ? await stop() : null;
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const at = (k) => r.marks.find((m) => m[0] === k)?.[1];
  const tStart = at('touchstart') ?? r.t0;
  const tEnd = r.marks.filter((m) => m[0] === 'touchend').pop()?.[1];
  const tSettled = r.marks.filter((m) => m[0] === 'movingOff').pop()?.[1];
  const inRange = (a, b) => r.frames.filter((t) => t >= a && t <= b);
  // Frames of a phase include the first frame after it so the interval that spans the boundary is counted.
  const fr = (a, b) => {
    const f = r.frames;
    const i0 = Math.max(0, f.findIndex((t) => t >= a) - 1);
    let i1 = f.findIndex((t) => t > b);
    if (i1 < 0) i1 = f.length - 1;
    return f.slice(i0, i1 + 1);
  };
  const moves = r.moves.filter((m) => m.end && m.raf);
  return {
    ok,
    gesture: { ...g, ...timing },
    all: frameStats(inRange(tStart - 20, r.t1)),
    drag: tEnd ? frameStats(fr(tStart, tEnd)) : null,
    settle: tEnd && tSettled ? frameStats(fr(tEnd, tSettled + 300)) : null,
    marks: Object.fromEntries(r.marks.map((m) => [m[0], Math.round(m[1] - r.t0)])),
    react: r.commits.map((c) => Math.round(c - r.t0)),
    reactDuringDrag: r.commits.filter((c) => c > tStart && c < (tEnd ?? 0)).length,
    // In-page latency: input timestamp -> touchmove handler start (queueing), -> next rAF (the frame that renders it).
    inputQueueMs: median(moves.map((m) => m.start - m.ts)),
    inputToRafMs: median(moves.map((m) => m.raf - m.ts)),
    inputToRafMax: Math.max(0, ...moves.map((m) => m.raf - m.ts)),
    loaf: r.loaf.map((l) => ({ at: Math.round(l.start - r.t0), duration: Math.round(l.duration), blocking: Math.round(l.blocking), styleLayout: Math.round(l.duration - (l.styleAndLayoutStart - l.start)), scripts: l.scripts.filter((s) => s.duration >= 3) })),
    longtasks: r.longtasks.map((l) => ({ at: Math.round(l.start - r.t0), duration: Math.round(l.duration) })),
    events,
  };
}

const summarize = (atts) => {
  const ok = atts.filter((a) => a.ok);
  const pick = (k, f) => ok.map((a) => a[k]?.[f]).filter((x) => x != null);
  const out = { attempts: atts.length, ok: ok.length };
  for (const k of ['all', 'drag', 'settle'])
    out[k] = {
      worstMedian: median(pick(k, 'worst')),
      worstMax: Math.max(0, ...pick(k, 'worst')),
      p95Median: median(pick(k, 'p95')),
      over25Median: median(pick(k, 'over25')),
      over25Max: Math.max(0, ...pick(k, 'over25')),
      droppedMedian: median(pick(k, 'dropped')),
      droppedMax: Math.max(0, ...pick(k, 'dropped')),
      perAttempt: ok.map((a) => `${a[k]?.worst}/${a[k]?.over25}`).join(' '),
    };
  out.inputQueueMedian = median(ok.map((a) => a.inputQueueMs));
  out.inputToRafMedian = median(ok.map((a) => a.inputToRafMs));
  out.inputToRafMax = Math.max(0, ...ok.map((a) => a.inputToRafMax));
  out.reactDuringDragMax = Math.max(0, ...ok.map((a) => a.reactDuringDrag));
  out.loafCountMedian = median(ok.map((a) => a.loaf.length));
  out.loafWorst = Math.max(0, ...ok.flatMap((a) => a.loaf.map((l) => l.duration)));
  return out;
};

const browser = await chromium.launch();
const all = {};
for (const key of (process.env.SCEN ?? 'a,b,c,d,e').split(',')) {
  const sc = SCENARIOS[key];
  all[key] = { name: sc.name };
  for (const rate of THROTTLES) {
    const { ctx, page, cdp } = await newPhone(browser);
    const atts = [];
    for (let i = 0; i < ATTEMPTS; i++) {
      const a = await attempt(page, cdp, sc, rate, false);
      delete a.events;
      atts.push(a);
    }
    const s = summarize(atts);
    let tr = null;
    if (TRACE) {
      const a = await attempt(page, cdp, sc, rate, true);
      const file = path.join(TRACES, `${key}-${rate}x.json`);
      fs.writeFileSync(file, JSON.stringify({ traceEvents: a.events }));
      const an = analyze(a.events);
      tr = { file, ok: a.ok, frames: a.all, marks: an.marks, phases: an.phases, latency: an.latency, longTasks: an.longTasks, perFrame: an.frames.filter((f) => f.total > 0.3 || f.phase === 'dragStart' || f.phase === 'settleEnd') };
    }
    all[key][`${rate}x`] = { summary: s, attempts: atts, trace: tr };
    console.log(
      `${key} ${rate}x ok ${s.ok}/${s.attempts} | all worst ${s.all.worstMedian} (max ${s.all.worstMax}) >25ms ${s.all.over25Median} (max ${s.all.over25Max}) p95 ${s.all.p95Median} | drag worst ${s.drag.worstMedian} >25 ${s.drag.over25Median} | settle worst ${s.settle.worstMedian} >25 ${s.settle.over25Median} | inputQ ${s.inputQueueMedian?.toFixed(1)} toRaf ${s.inputToRafMedian?.toFixed(1)} | react-in-drag ${s.reactDuringDragMax} | loaf ${s.loafCountMedian} worst ${s.loafWorst} | [${s.all.perAttempt}]` +
        (tr ? ` | trace drag/frame med ${tr.phases.drag?.mainMsPerFrameMedian} dragStart ${tr.phases.dragStart?.mainMsTotal} settleEnd ${tr.phases.settleEnd?.mainMsTotal} TOUCH_MOVED ${JSON.stringify(tr.latency.TOUCH_MOVED)}` : ''),
    );
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, `gestures-${key}.json`), JSON.stringify(all[key], null, 1));
}
await browser.close();
