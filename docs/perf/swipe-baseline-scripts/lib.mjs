// Shared harness for swipe-navigation perf measurement. Phone profile (390x844, isMobile, hasTouch, DSF 3).
// Parameterised so it can be rerun against a production build:
//   REPO   path to a checkout with node_modules/playwright (default: the swipe-nav-spike worktree)
//   BASE   base URL (default http://localhost:8799)
//   CONFIG JSON overriding any key of DEFAULT_CONFIG (selectors, routes, settings key)
import { createRequire } from 'node:module';
import path from 'node:path';

export const REPO = process.env.REPO ?? '/Users/Isaac.Wang/Git/per/gram dash/.claude/worktrees/swipe-nav-spike';
const require = createRequire(path.join(REPO, 'package.json'));
export const { chromium } = require('playwright');
export const BASE = process.env.BASE ?? 'http://localhost:8799';

export const DEFAULT_CONFIG = {
  postId: 'demo-seed-1',
  settingsKey: 'swipe-spike-settings',
  settings: { slop: 14 },
  // Element whose attribute is present while a swipe (drag or settle spring) is in flight.
  movingSelector: '.swipe-root[data-moving]',
  // Ready markers per route.
  ready: {
    home: '.stagger-panel a[href^="/posts/"]',
    posts: 'ul.stagger a[href^="/posts/"]',
    growthMounted: '.swipe-page:nth-child(3) canvas',
    post: '.swipe-post [role="tabpanel"] canvas',
  },
  // Elements a gesture must not start on (they keep the touch).
  avoid: '[data-swipe-ignore], [data-swipe-seg], canvas, input, a, button, .pill-nav',
  pinOneTracked: true,
};
export const CONFIG = { ...DEFAULT_CONFIG, ...(process.env.CONFIG ? JSON.parse(process.env.CONFIG) : {}) };

export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };

/** In-page instrumentation, installed before any app script. */
function instrument({ settingsKey, settings }) {
  try {
    localStorage.setItem(settingsKey, JSON.stringify(settings));
  } catch {}
  const w = window;
  const P = (w.__perf = { commits: [], loaf: [], longtasks: [], moves: [], frames: [], recording: false, marks: [] });
  // React commit counter via a minimal devtools hook (production React calls onCommitFiberRoot when a hook exists).
  w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    renderers: new Map(),
    inject() {
      return 1;
    },
    onCommitFiberRoot() {
      P.commits.push(performance.now());
      if (P.recording) performance.mark('react-commit');
    },
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    checkDCE() {},
  };
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries())
        P.loaf.push({
          start: e.startTime,
          duration: e.duration,
          blocking: e.blockingDuration,
          renderStart: e.renderStart,
          styleAndLayoutStart: e.styleAndLayoutStart,
          scripts: e.scripts.map((s) => ({
            invoker: s.invoker,
            invokerType: s.invokerType,
            fn: s.sourceFunctionName,
            url: (s.sourceURL || '').split('/').pop(),
            charPos: s.sourceCharPosition,
            duration: Math.round(s.duration),
            forcedStyleLayout: Math.round(s.forcedStyleAndLayoutDuration),
          })),
        });
    }).observe({ type: 'long-animation-frame', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) P.longtasks.push({ start: e.startTime, duration: e.duration, attribution: e.attribution?.[0]?.containerType });
    }).observe({ type: 'longtask', buffered: true });
  } catch {}
  // Input latency (in-page part): touchmove hardware timestamp -> handler start -> handler end -> next rAF.
  window.addEventListener(
    'touchmove',
    (e) => {
      if (!P.recording) return;
      const m = { ts: e.timeStamp, start: performance.now(), end: 0, raf: 0 };
      P.moves.push(m);
    },
    { capture: true, passive: true },
  );
  window.addEventListener(
    'touchmove',
    () => {
      if (!P.recording) return;
      const m = P.moves[P.moves.length - 1];
      if (!m || m.end) return;
      m.end = performance.now();
      requestAnimationFrame((t) => (m.raf = t));
    },
    { passive: true },
  );
  for (const type of ['touchstart', 'touchend'])
    window.addEventListener(type, (e) => { if (!P.recording) return; P.marks.push([type, e.timeStamp]); performance.mark(type); }, { capture: true, passive: true });
  const push = history.pushState;
  history.pushState = function (...a) {
    P.marks.push(['url', performance.now(), String(a[2])]);
    performance.mark('url');
    return push.apply(this, a);
  };
  const rep = history.replaceState;
  history.replaceState = function (...a) {
    if (P.recording) P.marks.push(['urlReplace', performance.now(), String(a[2])]);
    return rep.apply(this, a);
  };
  // data-moving on/off.
  const watch = () => {
    const root = document.querySelector('.swipe-root');
    if (!root) return void setTimeout(watch, 50);
    new MutationObserver(() => {
      if (!P.recording) return;
      const k = root.hasAttribute('data-moving') ? 'movingOn' : 'movingOff';
      P.marks.push([k, performance.now()]);
      performance.mark(k);
    }).observe(root, { attributes: true, attributeFilter: ['data-moving'] });
    // Growth mount time (first child under page 3).
    const g = root.querySelectorAll('.swipe-page')[2];
    if (g) {
      if (g.firstElementChild) P.growthMountedAt = performance.now();
      else
        new MutationObserver((_, o) => {
          if (g.firstElementChild) {
            P.growthMountedAt = performance.now();
            o.disconnect();
          }
        }).observe(g, { childList: true });
    }
  };
  document.addEventListener('DOMContentLoaded', watch);
  P.startFrames = () => {
    P.frames = [];
    P.moves = [];
    P.marks = [];
    P.commits = [];
    P.recording = true;
    P.t0 = performance.now();
    performance.mark('perf:start');
    const gen = (P.gen = (P.gen ?? 0) + 1);
    const loop = (t) => {
      if (gen !== P.gen || !P.recording) return;
      P.frames.push(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  };
  P.stopFrames = () => {
    P.recording = false;
    P.t1 = performance.now();
    performance.mark('perf:stop');
    return {
      t0: P.t0,
      t1: P.t1,
      frames: P.frames,
      moves: P.moves,
      marks: P.marks,
      commits: P.commits.filter((c) => c >= P.t0 && c <= P.t1),
      loaf: P.loaf.filter((l) => l.start + l.duration >= P.t0 && l.start <= P.t1),
      longtasks: P.longtasks.filter((l) => l.start + l.duration >= P.t0 && l.start <= P.t1),
    };
  };
}

export async function newPhone(browser, { touch = true } = {}) {
  const ctx = await browser.newContext(touch ? PHONE : { viewport: PHONE.viewport, deviceScaleFactor: 3 });
  await ctx.addInitScript(instrument, { settingsKey: CONFIG.settingsKey, settings: CONFIG.settings });
  const page = await ctx.newPage();
  if (CONFIG.pinOneTracked) {
    // Same as tests/e2e/perf-frames.spec.ts: Home shows exactly one tracked post, so runs do not depend on DB state.
    await page.route('**/api/posts', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const res = await route.fetch();
      const posts = await res.json();
      await route.fulfill({ response: res, json: posts.map((p) => (p.id === CONFIG.postId ? { ...p, status: 'tracking' } : { ...p, status: 'complete' })) });
    });
  }
  const cdp = await ctx.newCDPSession(page);
  return { ctx, page, cdp };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FRAME = 1000 / 60;

/** A y coordinate inside the visible page content where a touch is not owned by a control. */
export async function safeY(page, x) {
  // Touches carry a radius, and Chromium's touch adjustment can retarget to a control up to ~radius away, so the whole
  // neighbourhood of the point must be free of controls, not just the point itself.
  return page.evaluate(
    ({ x, avoid }) => {
      const free = (y) =>
        [[0, 0], [-12, 0], [12, 0], [0, -12], [0, 12], [-12, -12], [12, 12], [-12, 12], [12, -12]].every(([ox, oy]) => {
          const el = document.elementFromPoint(Math.max(0, x + ox), y + oy);
          return el && el.closest('.swipe-root') && !el.closest(avoid);
        });
      for (let y = 420; y < 760; y += 8) if (free(y)) return y;
      for (let y = 140; y < 420; y += 8) if (free(y)) return y;
      return 600;
    },
    { x, avoid: CONFIG.avoid },
  );
}

/**
 * Touch gesture through the browser input pipeline (CDP Input.dispatchTouchEvent): touchStart, then one touchMove per
 * 16.7 ms frame (wall clock) along a straight line, an optional still hold, then touchEnd.
 * onMid(page) runs while the finger is down at the midpoint (used for the layer snapshot).
 */
export async function gesture(cdp, { x0, y0, dx, dy = 0, ms, holdMs = 0, onMid }) {
  // Sends are NOT awaited: Input.dispatchTouchEvent resolves only after the renderer acks the event, which would stretch
  // the drag whenever the main thread is slow. A finger does not wait for the page, so moves go out on a wall clock and
  // the browser queues/coalesces them exactly as it does for real input.
  const n = Math.max(1, Math.round(ms / FRAME));
  const pt = (x, y) => [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 1 }];
  const sent = [];
  sent.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) }));
  const t0 = performance.now();
  let x = x0,
    y = y0;
  for (let i = 1; i <= n; i++) {
    const due = t0 + i * FRAME;
    const wait = due - performance.now();
    if (wait > 2) await sleep(wait - 2);
    while (performance.now() < due) {}
    x = x0 + (dx * i) / n;
    y = y0 + (dy * i) / n + (i % 3 === 0 ? 1 : 0); // a real thumb wobbles a pixel
    sent.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x, y) }));
    if (onMid && i === Math.round(n / 2)) await onMid();
  }
  // Keep the last move's timing honest: release one frame after it (or after the still hold).
  await sleep(holdMs || FRAME);
  sent.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }));
  const wall = performance.now() - t0;
  await Promise.all(sent);
  return { wallMs: Math.round(wall), ackedMs: Math.round(performance.now() - t0) };
}

export function frameStats(frames) {
  const iv = [];
  for (let i = 1; i < frames.length; i++) iv.push(frames[i] - frames[i - 1]);
  const s = [...iv].sort((a, b) => a - b);
  const p = (q) => (s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0);
  return {
    frames: iv.length,
    worst: Math.round(Math.max(0, ...iv) * 10) / 10,
    p95: Math.round(p(0.95) * 10) / 10,
    over25: iv.filter((d) => d > 25).length,
    // At 60 Hz each missed vsync = one interval of ~33 ms; "dropped" = vsyncs missed.
    dropped: iv.reduce((a, d) => a + Math.max(0, Math.round(d / FRAME) - 1), 0),
    sum: Math.round(iv.reduce((a, b) => a + b, 0)),
  };
}

export const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};

export const TRACE_CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
  'blink.user_timing',
  'v8',
  'disabled-by-default-v8.gc',
  'cc',
  'viz',
  'input',
  'benchmark',
  'latencyInfo',
  'loading',
];

export async function startTrace(cdp) {
  const events = [];
  cdp.removeAllListeners('Tracing.dataCollected');
  cdp.on('Tracing.dataCollected', (d) => events.push(...d.value));
  await cdp.send('Tracing.start', { traceConfig: { includedCategories: TRACE_CATEGORIES, recordMode: 'recordAsMuchAsPossible' }, transferMode: 'ReportEvents' });
  return async () => {
    await new Promise((r) => {
      cdp.once('Tracing.tracingComplete', r);
      cdp.send('Tracing.end');
    });
    return events;
  };
}

export { sleep, FRAME };
