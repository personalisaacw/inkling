import { useEffect, useRef } from 'react';
import { DrawGate } from '../../charts/drawGate';
import { echarts, type EChartsOption } from '../../charts/echarts';
import { readTheme, useColorScheme, type ChartTheme } from '../../charts/theme';
import { prefersReducedMotion } from '../../motion';

interface Props {
  /** `draw` is true only for the first option of a new chart (and never under reduced motion). */
  build: (theme: ChartTheme, draw: boolean) => EChartsOption;
  /** Accessible summary; the data is also available as a table next to the chart. */
  label: string;
  height: number | string;
}

type Chart = ReturnType<typeof echarts.init>;

/**
 * The area fades in once the line has finished drawing. Any setOption while the line's clip animation runs
 * disturbs it (`animation: false` stops it dead; plain updates slow it), so the fade must wait for the 600ms draw.
 * The fade steps leave `animation` alone so the end-dot pop (560ms + 300ms) keeps running.
 */
const FADE_DELAY_MS = 620;

/**
 * Charts are created one at a time, each in its own task after a frame has been drawn: Home can mount a dozen at
 * once, and creating them back to back made one long frame. Charts on screen go first, in mount order. A chart below
 * the screen waits for an idle moment big enough to hold it and is drawn finished, with no draw-in: by the time
 * anyone scrolls to it the draw-in would have been over anyway.
 */
interface Job {
  el: HTMLElement;
  run: (draw: boolean) => void;
}
const queue: Job[] = [];
let scheduled = false;

function onScreen(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
}

const IDLE_NEEDED_MS = 16;

function schedule(idle = false) {
  if (scheduled || queue.length === 0) return;
  scheduled = true;
  const go = () => {
    scheduled = false;
    const i = queue.findIndex((j) => onScreen(j.el));
    if (i >= 0) {
      queue.splice(i, 1)[0].run(true);
      schedule();
    } else if (queue.length > 0) {
      // Only below-the-screen charts are left: wait for idle time that can hold one.
      scheduleIdle();
    }
  };
  if (idle) go();
  else requestAnimationFrame(() => setTimeout(go, 0));
}

let idlePending = false;
function scheduleIdle() {
  if (idlePending) return;
  idlePending = true;
  const fire = (d?: IdleDeadline) => {
    idlePending = false;
    if (d && d.timeRemaining() < IDLE_NEEDED_MS && !d.didTimeout) return scheduleIdle();
    const i = queue.findIndex((j) => onScreen(j.el));
    if (i >= 0) return schedule(true);
    queue.shift()?.run(false);
    schedule();
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(fire);
  else setTimeout(() => fire(), 50);
}

/** Adds a job; returns a cancel that drops it if it has not run yet. */
function enqueue(job: Job): () => void {
  queue.push(job);
  schedule();
  return () => {
    const i = queue.indexOf(job);
    if (i >= 0) queue.splice(i, 1);
  };
}

/** After `delay` ms, steps every series' area opacity from 0 to its full value over `ms` (ease-out). Returns a cancel. */
function fadeAreaIn(c: Chart, full: { areaStyle?: { opacity?: number } }[], delay: number, ms: number): () => void {
  let raf = 0;
  const timer = setTimeout(() => {
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const eased = 1 - (1 - k) ** 3;
      c.setOption({
        series: full.map((s) => ({ areaStyle: { ...s.areaStyle, opacity: (s.areaStyle?.opacity ?? 0) * eased } })),
      });
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }, delay);
  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
  };
}

/**
 * Thin ECharts wrapper: sizes to its container, rebuilds when data or colour scheme change.
 * Draw-in belongs to the chart instance: the gate is reset when the chart is created, so a remount
 * (stage change via `key`, StrictMode's second init) draws in and polling updates never do.
 */
export function EChart({ build, label, height }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<ReturnType<typeof echarts.init> | null>(null);
  const gate = useRef(new DrawGate());
  const cancelFade = useRef<() => void>(() => {});
  const scheme = useColorScheme();

  // The chart is created one task after the screen mounts, not inside it: building the canvas and painting its
  // first frame costs 10-30ms on a phone, and doing it in the same task as the screen's first render made that
  // frame freeze. The box already has its final height, so nothing moves when the canvas arrives.
  const buildRef = useRef(build);
  buildRef.current = build;

  const apply = useRef(() => {});
  apply.current = () => {
    const c = chart.current;
    if (!c) return;
    cancelFade.current();
    const build = buildRef.current;
    const theme = readTheme();
    const draw = gate.current.take(prefersReducedMotion());
    // While drawing, the area starts hidden (build sets opacity 0) and fades in over 300ms once the
    // line is half drawn. ECharts applies a style change instantly, so the fade is stepped here.
    c.setOption(build(theme, draw), { replaceMerge: ['series'] });
    if (draw) {
      const full = build(theme, false).series as { areaStyle?: { opacity?: number } }[];
      // Charts without an area (ViewsChart) have nothing to fade; stepping setOption would only disturb the draw.
      if (full.some((s) => s.areaStyle)) cancelFade.current = fadeAreaIn(c, full, FADE_DELAY_MS, 300);
    }
  };

  useEffect(() => {
    const el = box.current!;
    let ro: ResizeObserver | null = null;
    const cancelJob = enqueue({ el, run: (draw) => {
      const c = echarts.init(el, undefined, { renderer: 'canvas' });
      chart.current = c;
      gate.current.reset();
      // Below the screen: skip the draw-in (the gate's first take is spent here).
      if (!draw) gate.current.take(true);
      // The observer fires once as soon as it starts observing; resizing then would stop the draw-in,
      // so only resize when the size really changed.
      let size = `${el.clientWidth}x${el.clientHeight}`;
      ro = new ResizeObserver(() => {
        const now = `${el.clientWidth}x${el.clientHeight}`;
        if (now === size) return;
        size = now;
        c.resize();
      });
      ro.observe(el);
      apply.current();
    } });
    return () => {
      cancelJob();
      if (ro) ro.disconnect();
      cancelFade.current();
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  // `build` must be memoised by the caller. Data refreshes keep the user's zoom;
  // a colour-scheme change re-reads the CSS tokens. Before the chart exists the creation step above uses the latest build.
  useEffect(() => {
    apply.current();
  }, [build, scheme]);

  return (
    <div
      ref={box}
      role="img"
      aria-label={label}
      data-scheme={scheme}
      style={{ height, touchAction: 'pan-y', overflow: 'hidden' }}
      className="w-full"
    />
  );
}
