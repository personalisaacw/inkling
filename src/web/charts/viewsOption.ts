import { resample, WINDOWS, type Capture, type ChartView, type Gap, type WindowKey } from '../../shared/viewsSeries';
import { viewsAtAge } from '../../shared/usual';
import { formatCompact } from '../format';
import type { EChartsOption } from './echarts';
import type { ChartTheme } from './theme';

type Usual = { ages: number[]; views: number[] } | null;

/**
 * Fixed pixel grid margins. The option's `grid` and the drag overlay both read these, so they cannot drift.
 * The margins do not depend on the box size (the signature keeps it so a breakpoint can be added later), which
 * also means a resize never changes the option.
 */
export function plotGeometry(_width: number, _height: number, compact: boolean): { left: number; right: number; top: number; bottom: number } {
  return compact ? { left: 34, right: 10, top: 8, bottom: 24 } : { left: 40, right: 12, top: 10, bottom: 26 };
}

/** Maps age and value to pixels inside the chart box (and back for x), using the same geometry and y max as the option. */
export function plotMapper(width: number, height: number, compact: boolean, maxMin: number, yMax: number) {
  const g = plotGeometry(width, height, compact);
  const w = width - g.left - g.right;
  const h = height - g.top - g.bottom;
  return {
    x: (age: number) => g.left + (age / maxMin) * w,
    y: (v: number) => g.top + (1 - v / yMax) * h,
    age: (x: number) => Math.min(maxMin, Math.max(0, ((x - g.left) / w) * maxMin)),
    top: g.top,
    bottom: g.top + h,
  };
}

interface Base {
  view: ChartView;
  win: WindowKey;
  caps: Capture[];
  usual: Usual;
}

/** The captures that get drawn: one per step, the newest, and the real edges of each gap. */
export function plottedFor(caps: Capture[], win: WindowKey): Capture[] {
  return resample(caps, win).filter((c) => c.ageMin <= WINDOWS[win].maxMin);
}

/** "Your usual" at any age, linear between its grid ages. Null with no curve. */
export function usualAtFor(usual: Usual): (age: number) => number | null {
  if (!usual) return () => null;
  const pts = usual.ages.map((ageMin, i) => ({ ageMin, views: usual.views[i] }));
  return (age) => viewsAtAge(pts, age);
}

/** The usual line over the window, ending exactly at the window's right edge when the curve reaches it. */
function usualPoints(usual: Usual, maxMin: number): [number, number][] {
  if (!usual) return [];
  const out: [number, number][] = [];
  usual.ages.forEach((a, i) => {
    if (a <= maxMin) out.push([a, usual.views[i]]);
  });
  const last = out[out.length - 1];
  if (last && last[0] < maxMin) {
    const edge = usualAtFor(usual)(maxMin);
    if (edge !== null) out.push([maxMin, edge]);
  }
  return out;
}

const pickAll = (c: Capture): number | null => c.views;
const pickNon = (c: Capture): number | null => c.nonFollower;
const pickFol = (c: Capture): number | null => c.follower;

/** 1.12 x the largest value on screen, the usual line included. */
export function yMaxFor({ view, win, caps, usual }: Base): number {
  const picks = view === 'all' ? [pickAll] : [pickNon, pickFol];
  let top = 0;
  for (const c of plottedFor(caps, win)) for (const p of picks) top = Math.max(top, p(c) ?? 0);
  if (view === 'all') for (const [, v] of usualPoints(usual, WINDOWS[win].maxMin)) top = Math.max(top, v);
  return top > 0 ? top * 1.12 : 10;
}

let stripeCache: { ink: string; canvas: HTMLCanvasElement } | null = null;
/** Diagonal ink stripes at 10%, an 8px tile. */
function stripes(ink: string): HTMLCanvasElement {
  if (stripeCache?.ink === ink) return stripeCache.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 8;
  const g = canvas.getContext('2d');
  if (g) {
    g.globalAlpha = 0.1;
    g.strokeStyle = ink;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-2, 10);
    g.lineTo(10, -2);
    g.moveTo(-2, 2);
    g.lineTo(2, -2);
    g.moveTo(6, 10);
    g.lineTo(10, 6);
    g.stroke();
  }
  stripeCache = { ink, canvas };
  return canvas;
}

/** Contiguous runs of plotted captures: a run ends where a past gap's bounding captures meet. */
function runsOf(pts: Capture[], gaps: Gap[]): Capture[][] {
  const past = gaps.filter((g) => !g.live);
  const out: Capture[][] = [];
  let cur: Capture[] = [];
  pts.forEach((p, i) => {
    const prev = pts[i - 1];
    if (prev && past.some((g) => g.fromMin === prev.ageMin && g.toMin === p.ageMin)) {
      out.push(cur);
      cur = [];
    }
    cur.push(p);
  });
  if (cur.length) out.push(cur);
  return out;
}

interface Seg {
  pts: Capture[];
  projected: boolean;
}

/** Splits a run into stretches by style. An edge is dashed when it ends on a projected capture; a missing value breaks the line. */
function segments(run: Capture[], pick: (c: Capture) => number | null, byProjection: boolean): Seg[] {
  const out: Seg[] = [];
  let cur: Seg | null = null;
  let prev: Capture | null = null;
  for (const p of run) {
    if (pick(p) === null) {
      cur = null;
      prev = null;
      continue;
    }
    const dashed = byProjection && p.projected;
    if (!prev || !cur) {
      cur = { pts: [p], projected: false };
      out.push(cur);
    } else {
      if (cur.pts.length === 1) cur.projected = dashed;
      if (cur.projected !== dashed) {
        cur = { pts: [prev], projected: dashed };
        out.push(cur);
      }
      cur.pts.push(p);
    }
    prev = p;
  }
  return out;
}

export function viewsOption(input: Base & { gaps: Gap[]; splitGap?: Gap | null; nowAgeMin: number; theme: ChartTheme; draw: boolean; compact?: boolean }): EChartsOption {
  const { view, win, caps, gaps, usual, theme, draw } = input;
  const splitGap = view === 'split' ? input.splitGap ?? null : null;
  const W = WINDOWS[win];
  const pts = plottedFor(caps, win);
  const yMax = yMaxFor(input);
  const lines =
    view === 'all'
      ? [{ pick: pickAll, color: theme.nonFollower }]
      : [{ pick: pickNon, color: theme.nonFollower }, { pick: pickFol, color: theme.follower }];
  const base = { type: 'line' as const, silent: true, smooth: false, emphasis: { disabled: true } };
  const series: object[] = [];

  const usualLine = view === 'all' ? usualPoints(usual, W.maxMin) : [];
  if (usualLine.length > 0) {
    series.push({ ...base, data: usualLine, showSymbol: false, lineStyle: { color: theme.ink3, width: 2, type: [6, 5] }, z: 1 });
  }

  const runs = runsOf(pts, gaps);
  // Split lines start at the origin like "This post" does, only when the first plotted capture already has a split;
  // otherwise they start at their first real point (a false 0-to-first line would misstate the running totals).
  const first = pts[0];
  if (view === 'split' && first && first.ageMin > 0 && first.follower !== null) {
    const origin: Capture = { ageMin: 0, t: first.t - first.ageMin * 60_000, views: 0, follower: 0, nonFollower: 0, projected: false, splitUpdateAt: null };
    runs[0] = [origin, ...runs[0]];
  }
  for (const l of lines) {
    for (const run of runs) {
      for (const seg of segments(run, l.pick, view === 'split')) {
        series.push({
          ...base,
          data: seg.pts.map((p) => [p.ageMin, l.pick(p)]),
          showSymbol: seg.pts.length === 1,
          symbolSize: 6,
          itemStyle: { color: l.color },
          lineStyle: { color: l.color, width: 3, cap: 'round', join: 'round', ...(seg.projected ? { type: [6, 4] } : {}) },
          z: 3,
        });
      }
    }
    for (const g of gaps) {
      const a = pts.find((c) => c.ageMin === g.fromMin);
      const b = pts.find((c) => c.ageMin === g.toMin);
      if (g.live) {
        const v = a ? l.pick(a) : null;
        if (a && v !== null) {
          series.push({ ...base, data: [[a.ageMin, v]], showSymbol: true, symbol: 'circle', symbolSize: 7, itemStyle: { color: l.color }, lineStyle: { color: l.color }, z: 4 });
        }
        continue;
      }
      const va = a ? l.pick(a) : null;
      const vb = b ? l.pick(b) : null;
      if (a && b && va !== null && vb !== null) {
        series.push({ ...base, data: [[a.ageMin, va], [b.ageMin, vb]], showSymbol: false, lineStyle: { color: l.color, width: 2, type: [2, 4], cap: 'round' }, z: 2 });
      }
    }
  }

  // Capture gaps say "No data yet"; the split view's late-start stretch says "No split yet" (same stripes, label only while live).
  const bands = [...gaps.map((g) => ({ g, text: 'No data yet' })), ...(splitGap ? [{ g: splitGap, text: 'No split yet' }] : [])]
    .filter(({ g }) => g.fromMin < W.maxMin)
    .map(({ g, text }) => [
      {
        xAxis: g.fromMin,
        itemStyle: { color: { image: stripes(theme.ink), repeat: 'repeat' }, opacity: 1 },
        label: { show: g.live, position: 'insideTop', formatter: text, color: theme.ink3, fontSize: 11 },
      },
      { xAxis: Math.min(g.toMin, W.maxMin) },
    ]);
  if (bands.length > 0) series.push({ ...base, data: [], markArea: { silent: true, data: bands } });

  const interval = W.maxMin / (W.ticks.length - 1);
  return {
    animation: draw,
    animationDuration: 600,
    animationEasing: 'cubicOut',
    animationDurationUpdate: 0,
    textStyle: { fontFamily: theme.font },
    grid: plotGeometry(0, 0, input.compact ?? false),
    xAxis: {
      type: 'value',
      min: 0,
      max: W.maxMin,
      interval,
      axisTick: { show: false },
      splitLine: { show: false },
      axisLine: { lineStyle: { color: theme.line } },
      axisLabel: { color: theme.ink3, fontSize: 12, formatter: (v: number) => W.ticks.find((k) => Math.abs(k.at - v) < 1e-6)?.label ?? '' },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: yMax,
      splitNumber: 2,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: theme.ink3, fontSize: 12, formatter: (v: number) => (v >= yMax * 0.99 ? '' : formatCompact(v)) },
      splitLine: { lineStyle: { color: theme.line } },
    },
    series,
  };
}
