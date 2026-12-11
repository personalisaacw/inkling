import { localDate, weekStart } from './goal';

export type GrowthRange = 'week' | 'month' | '3months' | 'all';
export const RANGE_DAYS = { week: 7, month: 30, '3months': 90 } as const;
export const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;

/** hour = epoch ms of the UTC hour start. */
export interface HourPoint {
  hour: number;
  followers: number;
  rebuilt: boolean;
}
export interface GrowthPoint {
  t: number;
  followers: number;
  rebuilt: boolean;
}
export interface Snapshot {
  t: number;
  followers: number;
}
export type PostType = 'reel' | 'post' | 'story';
export interface PostRef {
  id: string;
  postedAt: number;
  type: PostType;
  thumbnailUrl: string | null;
}
export type Comparison =
  | { kind: 'more' | 'about' | 'less' }
  | { kind: 'learning'; have: number; need: number }
  | null;
export interface Moment {
  postIds: string[];
  start: number;
  end: number;
  change: number;
  inProgress: boolean;
}
export interface DayRow {
  date: string;
  followers: number;
  change: number | null;
  rebuilt: boolean;
}

export function postType(mediaProductType: string | null): PostType {
  if (mediaProductType === 'REELS') return 'reel';
  if (mediaProductType === 'STORY') return 'story';
  return 'post';
}

export function enabledRanges(firstPointAt: number | null, now: number): GrowthRange[] {
  const out: GrowthRange[] = ['week'];
  if (firstPointAt === null) return out;
  const span = now - firstPointAt;
  if (span >= RANGE_DAYS.month * DAY_MS) out.push('month');
  if (span >= RANGE_DAYS['3months'] * DAY_MS) out.push('3months');
  if (span > 7 * DAY_MS) out.push('all');
  return out;
}

export function defaultRange(enabled: GrowthRange[], stored: string | null): GrowthRange {
  const hit = enabled.find((r) => r === stored);
  if (hit) return hit;
  return enabled.includes('month') ? 'month' : 'week';
}

export function rangeStart(range: GrowthRange, firstPointAt: number, now: number): number {
  if (range === 'all') return firstPointAt;
  return Math.max(firstPointAt, now - RANGE_DAYS[range] * DAY_MS);
}

const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

/** Offset of `tz` from UTC (ms, east positive) in force at instant `t`. */
function offsetAt(tz: string, t: number): number {
  let f = offsetFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    offsetFormatters.set(tz, f);
  }
  const sec = Math.floor(t / 1000) * 1000;
  const v: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(sec))) if (p.type !== 'literal') v[p.type] = Number(p.value);
  return Date.UTC(v.year, v.month - 1, v.day, v.hour, v.minute, v.second) - sec;
}

const OFFSET_STEP_MS = 6 * HOUR_MS;

/**
 * Every distinct UTC offset `tz` has in [from, to] (ms), and the instants (to the minute) where the offset changes.
 * Samples every 6 hours, then binary-searches each change; no zone changes offset twice within 6 hours.
 */
export function utcOffsetsBetween(tz: string, from: number, to: number): { offsets: number[]; transitions: number[] } {
  const offsets = new Set<number>();
  const transitions: number[] = [];
  let prevT = from;
  let prev = offsetAt(tz, from);
  offsets.add(prev);
  const visit = (t: number) => {
    const o = offsetAt(tz, t);
    if (o !== prev) {
      let lo = prevT; // offset(lo) === prev
      let hi = t; // offset(hi) !== prev
      while (hi - lo > MIN_MS) {
        const mid = Math.floor((lo + hi) / 2 / MIN_MS) * MIN_MS;
        if (mid <= lo) break;
        if (offsetAt(tz, mid) === prev) lo = mid;
        else hi = mid;
      }
      transitions.push(hi);
      offsets.add(o);
    }
    prev = o;
    prevT = t;
  };
  for (let t = from + OFFSET_STEP_MS; t < to; t += OFFSET_STEP_MS) visit(t);
  if (to > from) visit(to);
  return { offsets: [...offsets], transitions };
}

function sortedHours(hours: HourPoint[]): HourPoint[] {
  return [...hours].sort((a, b) => a.hour - b.hour);
}

/** Last value per local date; a recorded hour beats rebuilt ones on the same date. */
export function dailyPoints(hours: HourPoint[], tz: string, _now: number): GrowthPoint[] {
  const byDate = new Map<string, HourPoint>();
  for (const h of sortedHours(hours)) {
    const d = localDate(h.hour, tz);
    const cur = byDate.get(d);
    if (!cur || cur.rebuilt === h.rebuilt || (cur.rebuilt && !h.rebuilt)) byDate.set(d, h);
  }
  return [...byDate.values()].map((h) => ({ t: h.hour, followers: h.followers, rebuilt: h.rebuilt }));
}

function toPoint(h: HourPoint): GrowthPoint {
  return { t: h.hour, followers: h.followers, rebuilt: h.rebuilt };
}

export function bucketPoints(
  hours: HourPoint[],
  range: GrowthRange,
  tz: string,
  now: number,
  firstPointAt: number,
): GrowthPoint[] {
  const sorted = sortedHours(hours);
  if (sorted.length === 0) return [];
  const start = rangeStart(range, firstPointAt, now);
  const latest = toPoint(sorted[sorted.length - 1]);
  let pts: GrowthPoint[];
  if (range === 'week') {
    pts = sorted.filter((h) => h.hour >= start).map(toPoint);
  } else if (range === 'all' && now - firstPointAt > 365 * DAY_MS) {
    const byWeek = new Map<string, GrowthPoint>();
    for (const p of dailyPoints(sorted, tz, now)) {
      if (p.t >= start) byWeek.set(weekStart(localDate(p.t, tz)), p);
    }
    pts = [...byWeek.values()];
  } else {
    pts = dailyPoints(sorted, tz, now).filter((p) => p.t >= start);
  }
  const last = pts[pts.length - 1];
  if (!last || last.t !== latest.t) {
    if (last && localDate(last.t, tz) === localDate(latest.t, tz)) pts[pts.length - 1] = latest;
    else pts.push(latest);
  }
  return pts;
}

/** Newest first. */
export function dayRows(
  hours: HourPoint[],
  range: GrowthRange,
  tz: string,
  now: number,
  firstPointAt: number,
): DayRow[] {
  const all = dailyPoints(hours, tz, now);
  const startDate = localDate(rangeStart(range, firstPointAt, now), tz);
  const rows: DayRow[] = [];
  all.forEach((p, i) => {
    const date = localDate(p.t, tz);
    if (date < startDate) return;
    rows.push({
      date,
      followers: p.followers,
      change: i > 0 ? p.followers - all[i - 1].followers : null,
      rebuilt: p.rebuilt,
    });
  });
  return rows.reverse();
}

const COVER_MS = 26 * HOUR_MS;

function nearest(points: GrowthPoint[], t: number): GrowthPoint | null {
  let best: GrowthPoint | null = null;
  for (const p of points) {
    if (best === null || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
  }
  return best && Math.abs(best.t - t) <= COVER_MS ? best : null;
}

function windowChange(daily: GrowthPoint[], start: number, end: number): number | null {
  const a = nearest(daily, start);
  const b = nearest(daily, end);
  return a && b ? b.followers - a.followers : null;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function compareToUsual(
  daily: GrowthPoint[],
  range: GrowthRange,
  now: number,
  firstPointAt: number,
): Comparison {
  if (range === 'all') return null;
  const L = RANGE_DAYS[range];
  const need = 3 * L;
  const have = Math.min(need, Math.floor((now - firstPointAt) / DAY_MS));
  if (have < need) return { kind: 'learning', have, need };
  const current = windowChange(daily, now - L * DAY_MS, now);
  const earlier: number[] = [];
  for (let k = 1; now - (k + 1) * L * DAY_MS >= firstPointAt - COVER_MS; k++) {
    const c = windowChange(daily, now - (k + 1) * L * DAY_MS, now - k * L * DAY_MS);
    if (c !== null) earlier.push(c);
  }
  if (current === null || earlier.length < 2) return { kind: 'learning', have: need - 1, need };
  const med = median(earlier);
  const margin = Math.max(2, 0.25 * Math.abs(med));
  if (current >= med + margin) return { kind: 'more' };
  if (current <= med - margin) return { kind: 'less' };
  return { kind: 'about' };
}

export const GROUP_GAP_MS = 60 * MIN_MS;
export const START_WINDOW_MS = 30 * MIN_MS;
export const MOMENT_SPAN_MS = 48 * HOUR_MS;
export const END_TOLERANCE_MS = 60 * MIN_MS;

/** Posts within GROUP_GAP_MS of the previous one form one group, oldest first. */
export function groupPosts(posts: PostRef[]): PostRef[][] {
  const groups: PostRef[][] = [];
  for (const p of [...posts].sort((a, b) => a.postedAt - b.postedAt)) {
    const g = groups[groups.length - 1];
    if (g && p.postedAt - g[g.length - 1].postedAt <= GROUP_GAP_MS) g.push(p);
    else groups.push([p]);
  }
  return groups;
}

export function findMoments(
  snapshots: Snapshot[],
  posts: PostRef[],
  from: number,
  now: number,
): Moment[] {
  const snaps = [...snapshots].sort((a, b) => a.t - b.t);
  const groups = groupPosts(posts);
  const moments: Moment[] = [];
  for (const g of groups) {
    const first = g[0].postedAt;
    const last = g[g.length - 1].postedAt;
    if (first < from) continue;
    let startSnap: Snapshot | null = null;
    for (const s of snaps) if (s.t >= first - START_WINDOW_MS && s.t <= first) startSnap = s;
    if (!startSnap) continue;
    const target = last + MOMENT_SPAN_MS;
    let endSnap: Snapshot | null = null;
    let inProgress: boolean;
    if (now >= target) {
      inProgress = false;
      for (const s of snaps) {
        const near = Math.abs(s.t - target) <= END_TOLERANCE_MS;
        if (near && (!endSnap || Math.abs(s.t - target) < Math.abs(endSnap.t - target))) {
          endSnap = s;
        }
      }
    } else {
      inProgress = true;
      for (const s of snaps) if (s.t <= now) endSnap = s;
    }
    if (!endSnap) continue;
    const change = endSnap.followers - startSnap.followers;
    if (change <= 0) continue;
    moments.push({ postIds: g.map((p) => p.id), start: startSnap.t, end: endSnap.t, change, inProgress });
  }
  moments.sort((a, b) => b.change - a.change || b.start - a.start);
  // A moment whose window overlaps a larger one already kept would count the same followers twice.
  const kept: Moment[] = [];
  for (const m of moments) {
    if (kept.some((k) => m.start < k.end && k.start < m.end)) continue;
    kept.push(m);
  }
  return kept.slice(0, 3);
}

export function isGettingStarted(firstPointAt: number | null, now: number): boolean {
  return firstPointAt === null || now - firstPointAt < DAY_MS;
}
