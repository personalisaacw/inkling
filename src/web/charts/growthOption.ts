import { DAY_MS, groupPosts, type GrowthPoint, type GrowthRange, type PostRef } from '../../shared/growth';
import { readout, shortDate } from '../../shared/growthCopy';
import { formatCompact, formatExact } from '../format';
import type { EChartsOption } from './echarts';
import type { ChartTheme } from './theme';

const HOUR_MS = 3_600_000;
const WEEK_GAP_MS = 2 * HOUR_MS;

/** Fixed pixel margins shared by the option's grid and the drag overlay, so they cannot drift. */
export const GROWTH_GEOMETRY = { left: 48, right: 14, top: 12, bottom: 26 } as const;

type Pair = [number, number];

const formatters = new Map<string, Intl.DateTimeFormat>();

/** One formatter per kind and zone: building an Intl.DateTimeFormat is far costlier than calling format(). */
function formatterFor(kind: 'day' | 'hour', tz: string): Intl.DateTimeFormat {
  const key = `${kind}|${tz}`;
  let f = formatters.get(key);
  if (!f) {
    f = kind === 'day' ? new Intl.DateTimeFormat('en-CA', { timeZone: tz }) : new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: true, timeZone: tz });
    formatters.set(key, f);
  }
  return f;
}

function localDayIndex(t: number, tz: string): number {
  const [y, m, d] = formatterFor('day', tz).format(t).split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/** True when the line must break between two consecutive points. Calendar days, so a 23h or 25h day is not a gap. */
function breaksBetween(a: GrowthPoint, b: GrowthPoint, range: GrowthRange, tz: string, sparse: boolean): boolean {
  // Week is hourly for recorded data; rebuilt points (and the joint into recorded) are daily in every range.
  if (range === 'week' && !a.rebuilt) return b.t - a.t > WEEK_GAP_MS;
  if (sparse) return false; // weekly points (All, past a year) are one per step by design
  return localDayIndex(b.t, tz) - localDayIndex(a.t, tz) > 1;
}

/** Points as [t, v] pairs with a null wherever the line has to break. */
function withGaps(points: GrowthPoint[], range: GrowthRange, tz: string, sparse: boolean): (Pair | null)[] {
  const out: (Pair | null)[] = [];
  points.forEach((p, i) => {
    const prev = points[i - 1];
    if (prev && breaksBetween(prev, p, range, tz, sparse)) out.push(null);
    out.push([p.t, p.followers]);
  });
  return out;
}

function isSparse(points: GrowthPoint[]): boolean {
  if (points.length < 3) return false;
  const diffs = points.slice(1).map((p, i) => p.t - points[i].t).sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)] > 1.5 * DAY_MS;
}

/** One marker per group of posts (within 60 minutes), on the line at the first post's time. Posts off the line are skipped. */
export function markerPoints(points: GrowthPoint[], posts: PostRef[], range: GrowthRange = 'week', tz = 'UTC'): Pair[] {
  const sparse = isSparse(points);
  const out: Pair[] = [];
  for (const group of groupPosts(posts)) {
    const t = group[0].postedAt;
    const i = points.findIndex((p) => p.t >= t);
    if (i < 0 || (i === 0 && points[0].t > t)) continue;
    const b = points[i];
    if (b.t === t) {
      out.push([t, b.followers]);
      continue;
    }
    const a = points[i - 1];
    if (breaksBetween(a, b, range, tz, sparse)) continue; // a marker in a gap would float off the line
    out.push([t, a.followers + ((b.followers - a.followers) * (t - a.t)) / (b.t - a.t)]);
  }
  return out;
}

/** The y axis bounds (data min and max padded 8%) and the data extremes that get the labels. */
export function growthYRange(points: GrowthPoint[]): { min: number; max: number; lo: number; hi: number } {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    lo = Math.min(lo, p.followers);
    hi = Math.max(hi, p.followers);
  }
  if (!Number.isFinite(lo)) return { min: 0, max: 1, lo: 0, hi: 0 };
  const pad = Math.max(hi - lo, 1) * 0.08;
  return { min: lo - pad, max: hi + pad, lo, hi };
}

const yLabel = (v: number): string => (v >= 100_000 ? formatCompact(v) : formatExact(v));

/** Maps time and value to pixels in the chart box, with the same geometry and bounds as the option. */
export function growthMapper(width: number, height: number, points: GrowthPoint[]) {
  const g = GROWTH_GEOMETRY;
  const w = width - g.left - g.right;
  const h = height - g.top - g.bottom;
  const t0 = points[0]?.t ?? 0;
  const span = Math.max((points[points.length - 1]?.t ?? 1) - t0, 1);
  const y = growthYRange(points);
  return {
    x: (t: number) => g.left + ((t - t0) / span) * w,
    y: (v: number) => g.top + (1 - (v - y.min) / (y.max - y.min)) * h,
    t: (x: number) => Math.min(t0 + span, Math.max(t0, t0 + ((x - g.left) / w) * span)),
    top: g.top,
    bottom: g.top + h,
  };
}

/** "on 8 Dec: 58 followers"; Week adds the hour: "on 8 Dec, 9 PM: 58 followers". */
export function readoutText(p: GrowthPoint, range: GrowthRange, tz: string): string {
  const date = shortDate(p.t, tz);
  const when =
    range === 'week'
      ? `${date}, ${formatterFor('hour', tz).format(p.t)}`
      : date;
  return readout(when, `${formatExact(p.followers)} follower${p.followers === 1 ? '' : 's'}`);
}

interface Input {
  points: GrowthPoint[];
  posts: PostRef[];
  theme: ChartTheme;
  draw: boolean;
  range?: GrowthRange;
  tz?: string;
}

export function growthOption({ points, posts, theme, draw, range = 'week', tz = 'UTC' }: Input): EChartsOption {
  const sparse = isSparse(points);
  const recorded = points.filter((p) => !p.rebuilt);
  const rebuilt = points.filter((p) => p.rebuilt);
  // The dashed line takes the first recorded point too, so the two lines join.
  const dashed = rebuilt.length > 0 && recorded[0] ? [...rebuilt, recorded[0]] : rebuilt;
  const y = growthYRange(points);
  const t0 = points[0]?.t ?? 0;
  const t1 = points[points.length - 1]?.t ?? 1;
  const base = { type: 'line' as const, silent: true, smooth: false, showSymbol: false, emphasis: { disabled: true } };
  const hairline = { silent: true, symbol: 'none', lineStyle: { color: theme.line, width: 1, type: 'solid' as const } };

  return {
    animation: draw,
    animationDuration: 600,
    animationEasing: 'cubicOut',
    animationDurationUpdate: 0,
    textStyle: { fontFamily: theme.font },
    grid: { ...GROWTH_GEOMETRY },
    xAxis: {
      type: 'value',
      min: t0,
      max: t1,
      interval: Math.max(t1 - t0, 1),
      axisTick: { show: false },
      splitLine: { show: false },
      axisLine: { show: false },
      axisLabel: {
        color: theme.ink3,
        fontSize: 12,
        alignMinLabel: 'left',
        alignMaxLabel: 'right',
        formatter: (v: number) => (v === t0 ? shortDate(t0, tz) : v === t1 ? 'Today' : ''),
      },
    },
    yAxis: {
      type: 'value',
      min: y.min,
      max: y.max,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { show: false },
      splitLine: { show: false },
    },
    series: [
      {
        ...base,
        data: withGaps(recorded, range, tz, sparse),
        lineStyle: { color: theme.nonFollower, width: 3, cap: 'round', join: 'round' },
        itemStyle: { color: theme.nonFollower },
        z: 3,
        // The only gridlines: hairlines at the lowest and highest value, labelled at the left edge.
        markLine: {
          ...hairline,
          animation: false,
          label: { show: true, position: 'start', color: theme.ink3, fontSize: 12, distance: 8, formatter: (p: { value: number }) => yLabel(p.value) },
          data: [{ yAxis: y.lo }, { yAxis: y.hi }],
        },
      },
      {
        ...base,
        data: withGaps(dashed, range, tz, sparse),
        lineStyle: { color: theme.ink3, width: 2, type: [6, 5] },
        itemStyle: { color: theme.ink3 },
        z: 2,
      },
      {
        type: 'scatter',
        silent: true,
        symbol: 'circle',
        symbolSize: 9,
        itemStyle: { color: theme.surface, borderColor: theme.ink, borderWidth: 1.6 },
        data: markerPoints(points, posts, range, tz),
        z: 4,
      },
    ],
  };
}
