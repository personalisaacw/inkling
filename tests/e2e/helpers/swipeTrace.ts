// Perf harness for the swipe specs: phone profile, CDP CPU throttle, Chrome trace, rAF interval log, LayerTree snapshot.
// A port of research/perf branch: docs/perf/swipe-baseline-scripts (lib.mjs, analyze.mjs, layers.mjs) to the app's real marks:
//   swipe:begin (first frame of a drag), swipe:rest (spring at rest), swipe:rendered (router committed), all emitted by
//   the shell and the floor page when the URL carries ?swipe-test=1.
import type { BrowserContext, CDPSession, Page } from '@playwright/test';

export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } as const;
export const FRAME = 1000 / 60;
/** One 60 Hz step, plus the timer jitter a headless run adds. */
export const LATE_MS = 16.9;
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const median = (a: number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
export const r1 = (x: number) => Math.round(x * 10) / 10;

/** Installed before any app script: React commit counter, rAF recorder, touch marks, long tasks, touchmove latency. */
function instrument(): void {
  const w = window as any;
  const P = (w.__perf = { commits: [] as number[], moves: [] as any[], frames: [] as number[], marks: [] as any[], longtasks: [] as any[], recording: false, gen: 0, t0: 0, t1: 0 });
  w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    renderers: new Map(),
    inject: () => 1,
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
      for (const e of l.getEntries()) P.longtasks.push({ start: e.startTime, duration: e.duration });
    }).observe({ type: 'longtask', buffered: true });
  } catch {}
  // Input latency, in-page part: handler start -> the next rAF (the frame that draws what the handler wrote).
  window.addEventListener(
    'touchmove',
    (e) => {
      if (!P.recording) return;
      const m = { ts: e.timeStamp, start: performance.now(), end: 0, raf: 0 };
      P.moves.push(m);
      queueMicrotask(() => {
        m.end = performance.now();
        requestAnimationFrame((t) => (m.raf = t));
      });
    },
    { capture: true, passive: true },
  );
  for (const type of ['touchstart', 'touchend'])
    window.addEventListener(
      type,
      (e) => {
        if (!P.recording) return;
        P.marks.push([type, e.timeStamp]);
        performance.mark(type);
      },
      { capture: true, passive: true },
    );
  // The shell's own marks, timestamped in page time for the rAF-interval windows.
  const mark = performance.mark.bind(performance);
  performance.mark = ((name: string, o?: PerformanceMarkOptions) => {
    if (P.recording && name.startsWith('swipe:')) P.marks.push([name, performance.now()]);
    return mark(name, o);
  }) as typeof performance.mark;
  // Resolves 350 ms after the spring came to rest (and, for a commit, the router rendered): one pending evaluate, so the
  // harness does not poll (a poll is main-thread work inside the gesture it is measuring).
  w.__settled = (commit: boolean) =>
    new Promise<string>((resolve) => {
      let rest = false;
      let fallback = 0;
      const orig = performance.mark;
      const check = (name: string) => {
        if (name === 'swipe:rest') rest = true;
        if (rest && (!commit || name === 'swipe:rendered') && (name === 'swipe:rendered' || !commit)) {
          performance.mark = orig;
          clearTimeout(fallback);
          setTimeout(() => resolve('settled'), 350);
        }
      };
      performance.mark = ((name: string, o?: PerformanceMarkOptions) => {
        const r = orig(name, o);
        if (name.startsWith('swipe:')) check(name);
        return r;
      }) as typeof performance.mark;
      fallback = window.setTimeout(() => resolve('timeout'), 15_000);
    });
  w.__startFrames = () => {
    P.frames = [];
    P.moves = [];
    P.marks = [];
    P.commits = [];
    P.recording = true;
    P.t0 = performance.now();
    mark('perf:start');
    const gen = ++P.gen;
    const loop = (t: number) => {
      if (gen !== P.gen || !P.recording) return;
      P.frames.push(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  };
  w.__stopFrames = () => {
    P.recording = false;
    P.t1 = performance.now();
    mark('perf:stop');
    return { t0: P.t0, t1: P.t1, frames: P.frames, moves: P.moves, marks: P.marks, commits: P.commits.filter((c: number) => c >= P.t0 && c <= P.t1) };
  };
}

export interface PageRun {
  t0: number;
  t1: number;
  frames: number[];
  moves: { ts: number; start: number; end: number; raf: number }[];
  marks: [string, number][];
  commits: number[];
}

export async function newPhone(context: BrowserContext): Promise<{ page: Page; cdp: CDPSession }> {
  const page = await context.newPage();
  await page.addInitScript(instrument);
  return { page, cdp: await context.newCDPSession(page) };
}

export const throttle = (cdp: CDPSession, rate: number) => cdp.send('Emulation.setCPUThrottlingRate', { rate });

const TRACE_CATEGORIES = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'blink.user_timing', 'input', 'latencyInfo'];

export async function startTrace(cdp: CDPSession): Promise<() => Promise<any[]>> {
  const events: any[] = [];
  cdp.removeAllListeners('Tracing.dataCollected');
  cdp.on('Tracing.dataCollected', (d: any) => events.push(...d.value));
  await cdp.send('Tracing.start', { traceConfig: { includedCategories: TRACE_CATEGORIES, recordMode: 'recordAsMuchAsPossible' }, transferMode: 'ReportEvents' } as any);
  return async () => {
    await new Promise<void>((r) => {
      cdp.once('Tracing.tracingComplete', () => r());
      void cdp.send('Tracing.end');
    });
    return events;
  };
}

/**
 * A finger through the browser input pipeline (CDP Input.dispatchTouchEvent): touchStart, one touchMove per 16.7 ms
 * (wall clock) along a straight line, an optional still hold, touchEnd. Sends are not awaited: a finger does not wait
 * for the page, so a slow main thread queues and coalesces moves exactly as it does for real input.
 */
export async function gesture(cdp: CDPSession, g: { x0: number; y0: number; dx: number; dy?: number; ms: number; holdMs?: number }) {
  const { x0, y0, dx, dy = 0, ms, holdMs = 0 } = g;
  const n = Math.max(1, Math.round(ms / FRAME));
  const pt = (x: number, y: number) => [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 1 }];
  const sent: Promise<unknown>[] = [];
  sent.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) }));
  const t0 = performance.now();
  for (let i = 1; i <= n; i++) {
    const due = t0 + i * FRAME;
    const wait = due - performance.now();
    if (wait > 2) await sleep(wait - 2);
    while (performance.now() < due) {
      /* spin to the frame boundary */
    }
    const x = x0 + (dx * i) / n;
    const y = y0 + (dy * i) / n + (i % 3 === 0 ? 1 : 0); // a real thumb wobbles a pixel
    sent.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x, y) }));
  }
  await sleep(holdMs || FRAME);
  sent.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }));
  await Promise.all(sent);
}

/** A y inside the visible page where a touch (and its radius) is not on a control. */
export function safeY(page: Page, x: number, avoid: string): Promise<number> {
  return page.evaluate(
    ({ x, avoid }) => {
      const free = (y: number) =>
        [[0, 0], [-12, 0], [12, 0], [0, -12], [0, 12], [-12, -12], [12, 12], [-12, 12], [12, -12]].every(([ox, oy]) => {
          const el = document.elementFromPoint(Math.max(0, x + ox), y + oy);
          return el && (el.closest('.swipe-clip') || el.closest('.swipe-post')) && !el.closest(avoid);
        });
      for (let y = 420; y < 760; y += 8) if (free(y)) return y;
      for (let y = 140; y < 420; y += 8) if (free(y)) return y;
      return 600;
    },
    { x, avoid },
  );
}

// ---------- trace analysis ----------
type Ev = any;
const BUCKET = (n: string): string | null => {
  if (n === 'UpdateLayoutTree' || n === 'RecalculateStyles') return 'style';
  if (n === 'Layout' || n === 'UpdateLayout') return 'layout';
  if (n === 'PrePaint' || n === 'CullRectUpdate') return 'prepaint';
  if (n === 'Paint' || n === 'PaintImage') return 'paint';
  if (n === 'Layerize' || n === 'UpdateLayer' || n === 'Commit' || n === 'UpdateLayerTree') return 'composite';
  if (/GC|Scavenge|MinorMS/i.test(n)) return 'gc';
  if (/^(FunctionCall|EventDispatch|FireAnimationFrame|TimerFire|EvaluateScript|RunMicrotasks|v8\.|V8\.|FireIdleCallback|XHRReadyStateChange|ParseHTML)/.test(n)) return 'script';
  return null;
};

export function mainThread(events: Ev[]): { pid: number; tid: number } {
  const mains = events.filter((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain');
  let best = mains[0];
  let n = -1;
  for (const m of mains) {
    const c = events.reduce((a, e) => a + (e.pid === m.pid && e.tid === m.tid && e.name === 'FunctionCall' ? 1 : 0), 0);
    if (c > n) {
      best = m;
      n = c;
    }
  }
  return best;
}

interface Rec {
  e: Ev;
  self: number;
  depth: number;
  parent: Rec | null;
}
function selfTimes(xs: Ev[]): Rec[] {
  xs.sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  const out: Rec[] = [];
  const stack: Rec[] = [];
  for (const e of xs) {
    while (stack.length && stack[stack.length - 1].e.ts + stack[stack.length - 1].e.dur <= e.ts) stack.pop();
    const rec: Rec = { e, self: e.dur, depth: stack.length, parent: stack[stack.length - 1] ?? null };
    if (rec.parent) rec.parent.self -= e.dur;
    stack.push(rec);
    out.push(rec);
  }
  return out;
}

export interface Frame {
  i: number;
  ts: number;
  end: number;
  /** Main-thread self time of everything that started in this frame, ms. */
  total: number;
  b: Record<string, number>;
  styleEls: number;
  layouts: number;
  paints: number;
  react: number;
  script: string[];
}

export interface TraceMarks {
  touchstart: number | null;
  begin: number | null;
  rest: number | null;
  rendered: number | null;
  /** The deferred data-active / inert flip after the settle. */
  roles: number | null;
  stop: number | null;
}

export interface Analysis {
  marks: TraceMarks;
  frames: Frame[];
  /** Main-thread tasks (RunTask) longer than `ms`, in a window. */
  tasks(from: number, to: number, ms: number): { at: number; dur: number; what: string }[];
}

/** Marks come as blink.user_timing instants; frames are [BeginMainThreadFrame_k, _k+1) on the busiest renderer main thread. */
export function analyze(events: Ev[]): Analysis {
  const m = mainThread(events);
  const onMain = (e: Ev) => e.pid === m.pid && e.tid === m.tid;
  const at: Record<string, number[]> = {};
  for (const e of events) if (e.cat?.includes('blink.user_timing') && (e.ph === 'R' || e.ph === 'I' || e.ph === 'n')) (at[e.name] ??= []).push(e.ts);
  const first = (k: string, after = -Infinity) => (at[k] ?? []).filter((t) => t >= after).sort((a, b) => a - b)[0] ?? null;
  const last = (k: string) => (at[k] ? Math.max(...at[k]) : null);
  const start = first('perf:start');
  const stop = last('perf:stop');
  const lo = start ?? Math.min(...events.filter((e) => e.ts).map((e) => e.ts));
  const hi = stop ?? Math.max(...events.filter((e) => e.ts).map((e) => e.ts + (e.dur ?? 0)));
  const touchstart = first('touchstart', lo);
  const begin = first('swipe:begin', lo);
  const rest = first('swipe:rest', begin ?? lo);
  const rendered = first('swipe:rendered', rest ?? lo);
  const roles = first('swipe:roles', rest ?? lo);
  const xs = events.filter((e) => onMain(e) && e.ph === 'X' && e.dur != null && e.ts + e.dur >= lo && e.ts <= hi);
  const st = selfTimes(xs);
  const bmf = events
    .filter((e) => onMain(e) && e.name === 'BeginMainThreadFrame' && e.ts >= lo && e.ts <= hi)
    .map((e) => e.ts)
    .sort((a, b) => a - b);
  const frames: Frame[] = bmf.map((ts, i) => ({ i, ts, end: bmf[i + 1] ?? hi, total: 0, b: {}, styleEls: 0, layouts: 0, paints: 0, react: 0, script: [] }));
  const frameAt = (ts: number): Frame | null => {
    let a = 0;
    let z = frames.length - 1;
    let ans = -1;
    while (a <= z) {
      const mid = (a + z) >> 1;
      if (frames[mid].ts <= ts) {
        ans = mid;
        a = mid + 1;
      } else z = mid - 1;
    }
    return ans >= 0 ? frames[ans] : null;
  };
  for (const r of st) {
    const f = frameAt(r.e.ts);
    if (!f) continue;
    f.total += Math.max(0, r.self) / 1000;
    const bk = BUCKET(r.e.name) ?? 'other';
    f.b[bk] = (f.b[bk] ?? 0) + Math.max(0, r.self) / 1000;
    if (r.e.name === 'UpdateLayoutTree') f.styleEls += r.e.args?.elementCount ?? 0;
    if (r.e.name === 'Layout') f.layouts++;
    if (r.e.name === 'Paint') f.paints++;
    if (['EventDispatch', 'FireAnimationFrame', 'TimerFire', 'FunctionCall', 'FireIdleCallback'].includes(r.e.name) && r.e.dur > 300 && !(r.parent && ['EventDispatch', 'FireAnimationFrame', 'TimerFire', 'FunctionCall'].includes(r.parent.e.name)))
      f.script.push(`${r.e.name}${r.e.args?.data?.type ? ':' + r.e.args.data.type : ''}${r.e.name === 'FunctionCall' ? ':' + (r.e.args?.data?.functionName || '(anon)') + '@' + String(r.e.args?.data?.url || '').split('/').pop() : ''} ${r1(r.e.dur / 1000)}`);
  }
  for (const ts of at['react-commit'] ?? []) {
    const f = frameAt(ts);
    if (f) f.react++;
  }
  for (const f of frames) {
    f.total = r1(f.total);
    for (const k of Object.keys(f.b)) f.b[k] = r1(f.b[k]);
  }
  return {
    marks: { touchstart, begin, rest, rendered, roles, stop },
    frames,
    tasks: (from, to, ms) =>
      st
        .filter((r) => r.depth === 0 && r.e.name === 'RunTask' && r.e.dur > ms * 1000 && r.e.ts >= from && r.e.ts <= to)
        .map((r) => {
          const inside = st.filter((c) => c.e.ts >= r.e.ts && c.e.ts + c.e.dur <= r.e.ts + r.e.dur && c !== r);
          const top = inside
            .filter((c) => ['EventDispatch', 'FireAnimationFrame', 'TimerFire', 'FunctionCall', 'FireIdleCallback', 'EvaluateScript', 'XHRReadyStateChange', 'ParseHTML'].includes(c.e.name))
            .sort((a, b) => b.e.dur - a.e.dur)
            .slice(0, 3)
            .map((c) => `${c.e.name}${c.e.args?.data?.type ? ':' + c.e.args.data.type : ''}${c.e.args?.data?.functionName ? ':' + c.e.args.data.functionName : ''}${c.e.args?.data?.url ? '@' + String(c.e.args.data.url).split('/').pop() : ''} ${r1(c.e.dur / 1000)}`);
          return { at: r1((r.e.ts - lo) / 1000), dur: r1(r.e.dur / 1000), what: top.join(' | ') };
        }),
  };
}

export interface GestureMetrics {
  /** rAF intervals (ms) from touchstart to rest + 300 ms. */
  intervals: number[];
  late: number;
  worst: number;
  hitchMsPerS: number;
  /** Main-thread ms of the frame holding swipe:begin / the last frame before the one holding swipe:rest. */
  firstFrameMs: number;
  lastMovingMs: number;
  /** The role swap: frames from the one holding swipe:rest through the one holding the next swipe:rendered. */
  swapMs: number;
  swapFrames: number;
  /** Main-thread ms of each frame in the swap window (rest frame first). */
  swapEach: number[];
  /** Frames from touchstart up to (not including) the first moving frame: worst main-thread ms and largest style recalc. */
  preMs: number;
  preEls: number;
  hasBegin: boolean;
  hasRest: boolean;
  hasRoles: boolean;
  /** Longest queued job (a timer or idle callback task over 8 ms) that started touchstart..rest, and rest..rest+700 ms (where a held chart build runs). */
  jobInGestureMs: number;
  jobAfterMs: number;
  /** touchstart .. last moving frame (the spring's last write). */
  dragLayouts: number;
  dragPaints: number;
  dragStyleEls: number;
  dragReact: number;
  swapLayouts: number;
  swapPaints: number;
  swapStyleEls: number;
  /** Handler start -> the rAF that draws it, ms. */
  moveToFrame: number[];
  rendered: boolean;
  frameDump: string[];
}

/** The longest main-thread task over 8 ms whose top call is a timer or an idle callback (a queued job, such as a chart build), in [from, to] (trace us). */
function queuedJobMs(a: Analysis, from: number | null, to: number | null): number {
  if (from == null || to == null) return 0;
  return Math.max(0, ...a.tasks(from, to, 8).filter((t) => /^(TimerFire|FireIdleCallback)/.test(t.what)).map((t) => t.dur));
}

/** One gesture's numbers from the page-side run (rAF log) and the trace. */
export function measureGesture(run: PageRun, a: Analysis): GestureMetrics {
  const mk = (k: string, after = -Infinity) => run.marks.find((m) => m[0] === k && m[1] >= after)?.[1];
  const tStart = mk('touchstart') ?? run.t0;
  const tRest = mk('swipe:rest', tStart);
  const winEnd = (tRest ?? run.t1) + 300;
  const f = run.frames;
  const i0 = Math.max(0, f.findIndex((t) => t >= tStart) - 1);
  let i1 = f.findIndex((t) => t > winEnd);
  if (i1 < 0) i1 = f.length - 1;
  const win = f.slice(i0, i1 + 1);
  const intervals: number[] = [];
  for (let i = 1; i < win.length; i++) intervals.push(win[i] - win[i - 1]);
  const late = intervals.filter((d) => d > LATE_MS);
  const dur = intervals.reduce((s, d) => s + d, 0) / 1000;
  const hitch = late.reduce((s, d) => s + (d - FRAME), 0);

  const frames = a.frames;
  const idx = (ts: number | null) => {
    if (ts == null) return -1;
    let ans = -1;
    for (let i = 0; i < frames.length; i++) if (frames[i].ts <= ts) ans = i;
    return ans;
  };
  const iT = idx(a.marks.touchstart);
  const iB = idx(a.marks.begin);
  const iR = idx(a.marks.rest);
  const iD = idx(a.marks.rendered);
  const iRo = idx(a.marks.roles);
  const drag = iT >= 0 && iR > 0 ? frames.slice(iT, iR) : [];
  // The window runs from the frame holding the rest mark through the later of the router's render and the role flip.
  const swapEnd = Math.max(iR, iD, iRo);
  const swap = iR >= 0 ? frames.slice(iR, swapEnd + 1) : [];
  const sum = (fs: Frame[], k: 'layouts' | 'paints' | 'react') => fs.reduce((s, x) => s + x[k], 0);
  const trimmed = run.moves.filter((m) => m.raf && m.end);
  return {
    intervals,
    late: late.length,
    worst: r1(Math.max(0, ...intervals)),
    hitchMsPerS: dur > 0 ? r1(hitch / dur) : 0,
    firstFrameMs: iB >= 0 ? frames[iB].total : NaN,
    lastMovingMs: iR > 0 ? frames[iR - 1].total : NaN,
    swapMs: swap.length ? Math.max(...swap.map((x) => x.total)) : NaN,
    swapFrames: swap.length,
    swapEach: swap.map((x) => x.total),
    preMs: iT >= 0 && iB > iT ? Math.max(...frames.slice(iT, iB).map((x) => x.total)) : 0,
    preEls: iT >= 0 && iB > iT ? Math.max(...frames.slice(iT, iB).map((x) => x.styleEls)) : 0,
    hasBegin: a.marks.begin != null,
    hasRest: a.marks.rest != null,
    hasRoles: a.marks.roles != null,
    jobInGestureMs: queuedJobMs(a, a.marks.touchstart, a.marks.rest),
    jobAfterMs: queuedJobMs(a, a.marks.rest, a.marks.rest == null ? null : a.marks.rest + 700_000),
    dragLayouts: sum(drag, 'layouts'),
    dragPaints: sum(drag, 'paints'),
    dragStyleEls: Math.max(0, ...drag.map((x) => x.styleEls)),
    dragReact: run.commits.filter((c) => tRest != null && c > tStart && c < tRest).length,
    swapLayouts: sum(swap, 'layouts'),
    swapPaints: sum(swap, 'paints'),
    swapStyleEls: Math.max(0, ...swap.map((x) => x.styleEls)),
    moveToFrame: trimmed.map((m) => m.raf - m.start),
    rendered: iD >= 0,
    frameDump: frames
      .slice(Math.max(0, iT), Math.min(frames.length, swapEnd + 3))
      .filter((x) => x.total > 0.4 || x.layouts || x.paints || x.react)
      .map((x) => `#${x.i} ${x.total}ms ${JSON.stringify(x.b)} styleEls ${x.styleEls} layouts ${x.layouts} paints ${x.paints} react ${x.react} ${x.i === iB ? '[begin]' : ''}${x.i === iR ? '[rest]' : ''}${x.i === iD ? '[rendered]' : ''}${x.i === iRo ? '[roles]' : ''} ${x.script.join(' | ')}`),
  };
}

/** Composited layers (CDP LayerTree) at one moment: count and Chromium's memory upper bound at the device scale. */
export async function layerSnapshot(cdp: CDPSession, latest: { layers?: any[] }, dsf = 3) {
  const layers = latest.layers ?? [];
  const drawing = layers.filter((l) => l.drawsContent);
  const area = drawing.reduce((s, l) => s + l.width * l.height, 0);
  return { layers: layers.length, drawing: drawing.length, memMB: r1((area * dsf * dsf * 4) / 1048576), big: drawing.sort((a, b) => b.width * b.height - a.width * a.height).slice(0, 4).map((l) => `${Math.round(l.width)}x${Math.round(l.height)} paints ${l.paintCount}`) };
}
