import type { PreviousPost } from '../shared/api-types';
import { METRIC_KEYS, compareMetric, type Comparison, type MetricKey } from '../shared/compare';
import type { MediaPoint } from '../shared/types';

export type ViewMode = 'simple' | 'analytical';
export type Range = 5 | 15;

export const METRIC_LABEL: Record<MetricKey, string> = {
  views: 'Views',
  reach: 'Reach',
  likes: 'Likes',
  comments: 'Comments',
  shares: 'Shares',
  saved: 'Saves',
  follows: 'Follows',
  profileVisits: 'Profile visits',
};

export const GRID_LABEL: Record<MetricKey, string> = { ...METRIC_LABEL, profileVisits: 'Visits' };

export interface MetricView {
  key: MetricKey;
  value: number;
  cmp: Comparison | null;
  /** Non-null earlier values in range, oldest first. */
  bars: number[];
  /** This post's non-null values for the metric, oldest first. */
  line: number[];
}

/** Metrics in METRIC_KEYS order; a metric whose latest value is null is omitted. */
export function metricViews(latest: MediaPoint, points: MediaPoint[], previous: PreviousPost[], range: Range): MetricView[] {
  const inRange = previous.slice(0, range); // API order is newest first
  const out: MetricView[] = [];
  for (const key of METRIC_KEYS) {
    const value = latest[key];
    if (value === null) continue;
    const earlier = inRange.map((p) => p.values[key]);
    out.push({
      key,
      value,
      cmp: compareMetric(value, earlier),
      bars: earlier.filter((v): v is number => v !== null).reverse(),
      line: points.map((p) => p[key]).filter((v): v is number => v !== null),
    });
  }
  return out;
}

export function deltaView(deltaPct: number): { text: string; dir: 'up' | 'down' | 'flat'; sr: (n: number) => string } {
  const text = `${Math.abs(deltaPct)}%`;
  if (deltaPct > 0) return { text, dir: 'up', sr: (n) => `above your last ${n} posts` };
  if (deltaPct < 0) return { text, dir: 'down', sr: (n) => `below your last ${n} posts` };
  return { text, dir: 'flat', sr: (n) => `same as your last ${n} posts` };
}

/** Size step for a number in the desktop stats band, from its formatted length, so it stays inside its column. */
export function bandNumberSize(formatted: string): 'lg' | 'md' | 'sm' {
  if (formatted.length <= 5) return 'lg';
  if (formatted.length <= 6) return 'md';
  return 'sm';
}

const SIZE_ORDER = ['lg', 'md', 'sm'] as const;

/** One size for the whole band: the smallest step any number needs, so numbers, labels and percents stay aligned. */
export function bandSize(formattedValues: string[]): 'lg' | 'md' | 'sm' {
  let step = 0;
  for (const v of formattedValues) step = Math.max(step, SIZE_ORDER.indexOf(bandNumberSize(v)));
  return SIZE_ORDER[step];
}

const VIEW_KEY = 'gd.post.view';
const RANGE_KEY = 'gd.post.range';

function read(s: Pick<Storage, 'getItem'> | null, key: string): string | null {
  try {
    return s ? s.getItem(key) : null;
  } catch {
    return null;
  }
}

export function readViewMode(s: Pick<Storage, 'getItem'> | null): ViewMode {
  return read(s, VIEW_KEY) === 'analytical' ? 'analytical' : 'simple';
}

export function readRange(s: Pick<Storage, 'getItem'> | null): Range {
  return read(s, RANGE_KEY) === '15' ? 15 : 5;
}

export function savePref(s: Pick<Storage, 'setItem'> | null, key: 'gd.post.view' | 'gd.post.range', value: string): void {
  try {
    s?.setItem(key, value);
  } catch {
    // storage unavailable: the choice just isn't remembered
  }
}
