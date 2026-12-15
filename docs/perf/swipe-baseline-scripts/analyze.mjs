// Trace analysis for one gesture. Usage as a module (analyze(events)) or CLI: node analyze.mjs <trace.json> [--frames]
// Phases come from performance.mark()s the in-page harness emits (blink.user_timing):
//   perf:start, touchstart, movingOn (drag start: controller.begin()), touchend, movingOff (settled), url (navigate), perf:stop
import fs from 'node:fs';

const BUCKET = (n) => {
  if (n === 'UpdateLayoutTree' || n === 'RecalculateStyles' || n === 'ScheduleStyleRecalculation') return 'style';
  if (n === 'Layout' || n === 'UpdateLayout' || n === 'LocalFrameView::performLayout' || n === 'LocalFrameView::layout') return 'layout';
  if (n === 'PrePaint' || n === 'LocalFrameView::RunPrePaintLifecyclePhase' || n === 'CullRectUpdate') return 'prepaint';
  if (n === 'Paint' || n === 'PaintImage' || n === 'PaintSetup' || n === 'LocalFrameView::RunPaintLifecyclePhase') return 'paint';
  if (n === 'Layerize' || n === 'UpdateLayer' || n === 'Commit' || n === 'LocalFrameView::RunCompositingInputsLifecyclePhase' || n === 'UpdateLayerTree' || n === 'LayerTreeHost::WaitForCommitCompletion' || n === 'LocalFrameView::RunCompositingAssignmentsLifecyclePhase') return 'composite';
  if (/GC|Scavenge|MinorMS/i.test(n)) return 'gc';
  if (n === 'HitTest') return 'hittest';
  if (n === 'IntersectionObserverController::computeIntersections') return 'intersect';
  if (n === 'LocalFrameView::NotifyResizeObservers' || n === 'ResizeObserverController::DeliverObservations') return 'resizeObs';
  if (/^(FunctionCall|EventDispatch|FireAnimationFrame|TimerFire|EvaluateScript|RunMicrotasks|v8\.|V8\.|FireIdleCallback|XHRReadyStateChange|ParseHTML|ResourceReceivedData|ResourceFinish)/.test(n)) return 'script';
  return null;
};
const r1 = (x) => Math.round(x * 10) / 10;

export function mainThread(events) {
  // The renderer main thread that ran the most FunctionCalls (there can be several renderers).
  const mains = events.filter((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain');
  let best = null,
    n = -1;
  for (const m of mains) {
    const c = events.reduce((a, e) => a + (e.pid === m.pid && e.tid === m.tid && e.name === 'FunctionCall' ? 1 : 0), 0);
    if (c > n) (best = m), (n = c);
  }
  return best;
}

/** Self time per event on one thread: X events nested by time. Returns [{e, self, depth}] */
function selfTimes(xs) {
  xs.sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  const out = [];
  const stack = [];
  for (const e of xs) {
    while (stack.length && stack[stack.length - 1].e.ts + stack[stack.length - 1].e.dur <= e.ts) stack.pop();
    const rec = { e, self: e.dur, depth: stack.length, parent: stack[stack.length - 1] ?? null };
    if (rec.parent) rec.parent.self -= e.dur;
    stack.push(rec);
    out.push(rec);
  }
  return out;
}

export function analyze(events, { windowMarks } = {}) {
  const m = mainThread(events);
  const onMain = (e) => e.pid === m.pid && e.tid === m.tid;
  const marks = {};
  for (const e of events)
    if (e.cat?.includes('blink.user_timing') && (e.ph === 'R' || e.ph === 'I' || e.ph === 'n' || e.ph === 'b' || e.ph === 'X')) {
      const name = e.name;
      (marks[name] ??= []).push(e.ts);
    }
  const first = (k) => (marks[k] ? Math.min(...marks[k]) : null);
  const last = (k) => (marks[k] ? Math.max(...marks[k]) : null);
  const T = {
    start: first('perf:start'),
    touchstart: first('touchstart'),
    dragStart: first('movingOn'),
    touchend: last('touchend'),
    settled: last('movingOff'),
    url: first('url'),
    stop: last('perf:stop'),
  };
  const lo = T.start ?? Math.min(...events.filter((e) => e.ts).map((e) => e.ts));
  const hi = T.stop ?? Math.max(...events.filter((e) => e.ts).map((e) => e.ts + (e.dur ?? 0)));
  const xs = events.filter((e) => onMain(e) && e.ph === 'X' && e.dur != null && e.ts + e.dur >= lo && e.ts <= hi);
  const st = selfTimes(xs);
  const bmf = events.filter((e) => onMain(e) && e.name === 'BeginMainThreadFrame' && e.ts >= lo && e.ts <= hi).map((e) => e.ts).sort((a, b) => a - b);
  // Frame k = [bmf_k, bmf_k+1). Work before the first BeginMainThreadFrame belongs to frame -1 (ignored).
  const frames = bmf.map((ts, i) => ({
    i,
    ts,
    end: bmf[i + 1] ?? hi,
    total: 0,
    b: {},
    styleEls: 0,
    layoutObjs: 0,
    layoutDirty: 0,
    paints: 0,
    script: [],
    react: 0,
  }));
  const frameAt = (ts) => {
    let lo2 = 0,
      hi2 = frames.length - 1,
      ans = -1;
    while (lo2 <= hi2) {
      const mid = (lo2 + hi2) >> 1;
      if (frames[mid].ts <= ts) (ans = mid), (lo2 = mid + 1);
      else hi2 = mid - 1;
    }
    return ans >= 0 ? frames[ans] : null;
  };
  for (const r of st) {
    const f = frameAt(r.e.ts);
    if (!f) continue;
    f.total += Math.max(0, r.self) / 1000; // self times, so a frame's total equals the sum of its buckets
    const bk = BUCKET(r.e.name) ?? (r.e.name === 'RunTask' ? 'other' : 'other');
    f.b[bk] = (f.b[bk] ?? 0) + Math.max(0, r.self) / 1000;
    if (r.e.name === 'UpdateLayoutTree') f.styleEls += r.e.args?.elementCount ?? 0;
    if (r.e.name === 'Layout') {
      f.layoutObjs = Math.max(f.layoutObjs, r.e.args?.beginData?.totalObjects ?? 0);
      f.layoutDirty += r.e.args?.beginData?.dirtyObjects ?? 0;
    }
    if (r.e.name === 'Paint') f.paints++;
    if (['EventDispatch', 'FireAnimationFrame', 'TimerFire', 'FunctionCall', 'FireIdleCallback'].includes(r.e.name) && r.e.dur > 300 && !(r.parent && ['EventDispatch', 'FireAnimationFrame', 'TimerFire', 'FunctionCall'].includes(r.parent.e.name)))
      f.script.push(`${r.e.name}${r.e.args?.data?.type ? ':' + r.e.args.data.type : ''}${r.e.name === 'FunctionCall' ? ':' + (r.e.args?.data?.functionName || '(anon)') + '@' + (r.e.args?.data?.url || '').split('/').pop().replace(/-[A-Za-z0-9_]{8}\.js$/, '') : ''}${r.parent && /ResizeObserver/.test(r.parent.e.name) ? '[ResizeObserver]' : ''} ${r1(r.e.dur / 1000)}`);
  }
  for (const ts of marks['react-commit'] ?? []) {
    const f = frameAt(ts);
    if (f) f.react++;
  }
  // Raster (all threads) per frame by start time.
  const raster = events.filter((e) => e.ph === 'X' && e.dur && (e.name === 'RasterTask' || e.name === 'TaskGraphRunner::RunTask') && e.ts >= lo && e.ts <= hi);
  for (const r of raster) {
    if (r.name !== 'RasterTask') continue;
    const f = frameAt(r.ts);
    if (f) f.raster = (f.raster ?? 0) + r.dur / 1000;
  }
  const phaseOf = (f) => {
    if (T.dragStart && f.end > T.dragStart && f.ts <= T.dragStart) return 'dragStart';
    if (T.dragStart && T.touchend && f.ts > T.dragStart && f.ts < T.touchend) return 'drag';
    if (T.settled && f.end > T.settled && f.ts <= T.settled + 1) return 'settleEnd';
    if (T.touchend && T.settled && f.ts >= T.touchend && f.ts < T.settled) return 'settle';
    if (T.settled && f.ts > T.settled) return 'after';
    return 'pre';
  };
  for (const f of frames) {
    f.phase = phaseOf(f);
    f.total = r1(f.total);
    for (const k of Object.keys(f.b)) f.b[k] = r1(f.b[k]);
    f.raster = r1(f.raster ?? 0);
  }
  // Input latency: EventLatency TOUCH_MOVED (input timestamp -> presentation), pair each begin with the next end of same id.
  const lb = events.filter((e) => e.name === 'EventLatency' && e.ph === 'b').sort((a, b) => a.ts - b.ts);
  const le = events.filter((e) => e.name === 'EventLatency' && e.ph === 'e').sort((a, b) => a.ts - b.ts);
  const used = new Set();
  const lat = {};
  for (const b of lb) {
    const id = b.id2?.local ?? b.id2?.global ?? b.id;
    const e = le.find((x) => !used.has(x) && (x.id2?.local ?? x.id2?.global ?? x.id) === id && x.ts >= b.ts);
    if (!e) continue;
    used.add(e);
    if (b.ts < lo || b.ts > hi) continue;
    const t = b.args?.event_latency?.event_type;
    (lat[t] ??= []).push((e.ts - b.ts) / 1000);
  }
  const stat = (a) => {
    if (!a?.length) return null;
    const s = [...a].sort((x, y) => x - y);
    return { n: s.length, median: r1(s[Math.floor(s.length / 2)]), p95: r1(s[Math.min(s.length - 1, Math.floor(0.95 * s.length))]), max: r1(s[s.length - 1]) };
  };
  // Long tasks on main.
  const longTasks = st
    .filter((r) => r.depth === 0 && r.e.name === 'RunTask' && r.e.dur > 50000)
    .map((r) => {
      const inside = st.filter((c) => c.e.ts >= r.e.ts && c.e.ts + c.e.dur <= r.e.ts + r.e.dur && c !== r);
      const b = {};
      for (const c of inside) {
        const k = BUCKET(c.e.name) ?? 'other';
        b[k] = r1((b[k] ?? 0) + c.self / 1000);
      }
      const top = inside
        .filter((c) => ['EventDispatch', 'FireAnimationFrame', 'TimerFire', 'FunctionCall', 'FireIdleCallback', 'EvaluateScript', 'v8.compile', 'ParseHTML', 'XHRReadyStateChange'].includes(c.e.name))
        .sort((a, b2) => b2.e.dur - a.e.dur)
        .slice(0, 3)
        .map((c) => `${c.e.name}${c.e.args?.data?.type ? ':' + c.e.args.data.type : ''}${c.e.args?.data?.functionName ? ':' + c.e.args.data.functionName : ''}${c.e.args?.data?.url ? '@' + c.e.args.data.url.split('/').pop() : ''} ${r1(c.e.dur / 1000)}`);
      return { atMs: r1((r.e.ts - lo) / 1000), dur: r1(r.e.dur / 1000), b, top };
    });
  const sumPhase = (ph) => {
    const fs2 = frames.filter((f) => f.phase === ph);
    if (!fs2.length) return null;
    const b = {};
    for (const f of fs2) for (const [k, v] of Object.entries(f.b)) b[k] = (b[k] ?? 0) + v;
    const tot = fs2.map((f) => f.total);
    return {
      frames: fs2.length,
      mainMsTotal: r1(tot.reduce((a, x) => a + x, 0)),
      mainMsPerFrameMedian: r1([...tot].sort((a, b2) => a - b2)[Math.floor(tot.length / 2)]),
      mainMsPerFrameMax: r1(Math.max(...tot)),
      framesOver8_3: tot.filter((x) => x > 8.3).length,
      framesOver16_7: tot.filter((x) => x > 16.7).length,
      breakdownPerFrameAvg: Object.fromEntries(Object.entries(b).map(([k, v]) => [k, r1(v / fs2.length)]).sort((a, b2) => b2[1] - a[1])),
      framesWithStyle: fs2.filter((f) => (f.b.style ?? 0) > 0.05).length,
      framesWithLayout: fs2.filter((f) => (f.b.layout ?? 0) > 0.05).length,
      framesWithPaint: fs2.filter((f) => f.paints > 0).length,
      framesWithReact: fs2.filter((f) => f.react > 0).length,
      styleElsMedian: [...fs2.map((f) => f.styleEls)].sort((a, b2) => a - b2)[Math.floor(fs2.length / 2)],
      rasterMs: r1(fs2.reduce((a, f) => a + f.raster, 0)),
    };
  };
  const rel = (t) => (t == null ? null : r1((t - lo) / 1000));
  return {
    marks: Object.fromEntries(Object.entries(T).map(([k, v]) => [k, rel(v)])),
    phases: Object.fromEntries(['dragStart', 'drag', 'settle', 'settleEnd', 'after'].map((p) => [p, sumPhase(p)])),
    frames: frames.map((f) => ({ ...f, atMs: rel(f.ts), ts: undefined, end: undefined })),
    latency: Object.fromEntries(Object.entries(lat).map(([k, v]) => [k, stat(v)])),
    longTasks,
  };
}

if (process.argv[1]?.endsWith('analyze.mjs') && process.argv[2]) {
  const ev = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const a = analyze(Array.isArray(ev) ? ev : ev.traceEvents);
  const { frames, ...rest } = a;
  console.log(JSON.stringify(rest, null, 1));
  if (process.argv.includes('--frames'))
    for (const f of frames)
      if (f.total > 0.5 || f.phase === 'dragStart' || f.phase === 'settleEnd')
        console.log(`${f.atMs}ms [${f.phase}] main ${f.total} ${JSON.stringify(f.b)} styleEls ${f.styleEls} layout ${f.layoutObjs}/${f.layoutDirty} paints ${f.paints} raster ${f.raster} react ${f.react} ${f.script.join(' | ')}`);
}
