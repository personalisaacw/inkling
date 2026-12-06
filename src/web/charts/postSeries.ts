import type { MetaUpdate } from '../../shared/types';
import type { Stage, StagePoint } from '../chartStages';
import type { ChartTheme } from './theme';

const MIN_MS = 60_000;

export type Datum = { value: (number | null)[]; itemStyle?: { color: string; borderColor: string; borderWidth: number } };

export function lineSeries(name: string, color: string, opacity: number, t: ChartTheme, data: Datum[], dotted: boolean) {
  return {
    name,
    type: 'line' as const,
    showSymbol: true,
    symbol: 'circle',
    symbolSize: 5,
    connectNulls: false,
    lineStyle: { width: 2, color, type: dotted ? ('dotted' as const) : ('solid' as const) },
    itemStyle: { color, borderColor: t.surface, borderWidth: 0 },
    areaStyle: { color, opacity },
    emphasis: { disabled: true },
    data,
  };
}

/** Completed points as one solid series; the in-progress step as a dotted segment from the last completed point. */
export function seriesFor(name: string, color: string, opacity: number, t: ChartTheme, pts: StagePoint[], pick: (p: StagePoint) => number | null) {
  const done = pts.filter((p) => !p.partial);
  const live = pts.filter((p) => p.partial);
  // Projected and mixed points get a hollow dot: surface fill, series-coloured stroke.
  const toXY = (list: StagePoint[]): Datum[] =>
    list.map((p) => ({
      value: [p.x, pick(p)],
      ...(p.split === 'projected' || p.split === 'mixed' ? { itemStyle: { color: t.surface, borderColor: color, borderWidth: 1.8 } } : {}),
    }));
  const out = [lineSeries(name, color, opacity, t, toXY(done), false)];
  if (live.length > 0) out.push(lineSeries(name, color, opacity, t, toXY([...done.slice(-1), ...live]), true));
  return out;
}

export const hasNoSplit = (p: StagePoint) => p.split === 'none' || p.split === 'unavailable';

/** Exact views for steps that have no split, drawn as the neutral "All views" line. Null elsewhere (gaps). */
export const allViewsOf = (p: StagePoint): number | null => (hasNoSplit(p) ? p.total : null);

export const hasAllViewsSteps = (pts: StagePoint[]) => pts.some(hasNoSplit);
export const hasProjectedSteps = (pts: StagePoint[]) => pts.some((p) => p.split === 'projected' || p.split === 'mixed');

/** Split stages: the "All views" line for steps without a split (ink-3, 2px, solid, no area, filled dots). */
export function allViewsSeries(t: ChartTheme, pts: StagePoint[]) {
  return hasAllViewsSteps(pts) ? seriesFor('All views', t.ink3, 0, t, pts, allViewsOf) : [];
}

/** Explicit top of the y axis on split stages, so the band edge can span the plot. */
export function splitYMax(pts: StagePoint[]): number {
  let m = 0;
  for (const p of pts) m = Math.max(m, p.follower ?? 0, p.nonFollower ?? 0, hasNoSplit(p) ? p.total : 0);
  return m > 0 ? m * 1.15 : 8;
}

export interface MarksInput {
  points: StagePoint[];
  metaUpdates: MetaUpdate[];
  postedAt: number;
  /** Whole minutes of age, capped at the longest window. */
  ageKey: number;
  windowMin: number;
  yMax: number;
}

/**
 * Spec 6.2 extras on one data-less helper series: the Projected band (last update to newest minute) with a dashed
 * ink-3 left edge and an 11px label, and a short tick under the time axis at each update time inside the window.
 */
export function splitMarks(t: ChartTheme, { points, metaUpdates, postedAt, ageKey, windowMin, yMax }: MarksInput) {
  const ages = metaUpdates.map((u) => (u.t - postedAt) / MIN_MS);
  const projected = points.filter((p) => p.split === 'projected' || p.split === 'mixed');
  const last = points[points.length - 1];
  let band: object | undefined;
  let edge: object | undefined;
  if (projected.length > 0 && last) {
    const end = Math.min(last.to, ageKey);
    const lastUpdate = Math.max(-Infinity, ...ages.filter((a) => a <= end));
    const start = Math.max(0, Number.isFinite(lastUpdate) ? lastUpdate : projected[0].from);
    if (start < end) {
      band = {
        silent: true,
        itemStyle: { color: t.ink, opacity: 0.06 },
        label: { show: true, position: 'insideTopLeft', formatter: 'Projected', color: t.ink3, fontSize: 11 },
        data: [[{ xAxis: start }, { xAxis: end }]],
      };
      edge = {
        silent: true,
        symbol: 'none',
        animation: false,
        label: { show: false },
        lineStyle: { color: t.ink3, width: 1, type: 'dashed' },
        data: [[{ coord: [start, 0] }, { coord: [start, yMax] }]],
      };
    }
  }
  return {
    name: 'Meta updates',
    type: 'line' as const,
    silent: true,
    data: [],
    animation: false,
    ...(band ? { markArea: band, markLine: edge } : {}),
    markPoint: {
      silent: true,
      animation: false,
      symbol: 'rect',
      symbolSize: [2, 7],
      symbolOffset: [0, 6],
      itemStyle: { color: t.ink3 },
      label: { show: false },
      data: ages.filter((a) => a >= 0 && a <= windowMin).map((a) => ({ coord: [a, 0] })),
    },
  };
}

const WINDOW_TEXT: Record<Stage, string> = { '15m': 'first 15 minutes', '1h': 'first hour', '12h': 'first 12 hours', '60h': 'first 60 hours' };

/** Accessible summary. Claims a split only when the stage has one, and says how many minutes are measured or projected. */
export function chartAriaLabel(stage: Stage, splitStage: boolean, points: StagePoint[]): string {
  const total = Math.round(points.reduce((s, p) => s + p.total, 0)).toLocaleString('en-US');
  const hasSplit = splitStage && points.some((p) => p.follower !== null || p.nonFollower !== null);
  let label = `Views over the ${WINDOW_TEXT[stage]}${hasSplit ? ', split into estimated followers and non-followers' : ''}. ${total} views in the steps shown.`;
  if (hasSplit) {
    const measured = points.reduce((s, p) => s + p.mix.measured, 0);
    const projected = points.reduce((s, p) => s + p.mix.projected, 0);
    label += ` ${measured} minutes measured, ${projected} projected.`;
  }
  return label;
}
