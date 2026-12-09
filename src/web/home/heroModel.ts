import type { PostDetail, PostSummary } from '../../shared/api-types';
import type { MetaUpdate, MinuteRow } from '../../shared/types';
import { viewsCurve } from '../../shared/compare';
import { formatUsual, viewsAtAge } from '../../shared/usual';
import { LIVE_WINDOW_MS } from '../refresh';

export interface FirstHourSeries {
  /** Last minute drawn: min(age, 60), or 60 when not live. */
  upto: number;
  /** False means one 'All views' line. */
  split: boolean;
  /** Cumulative follower views, length upto+1 (empty if !split). */
  follower: number[];
  /** Cumulative total views (viewsCurve of the raw points, same basis as `usual`). */
  total: number[];
  usual: number[] | null;
  /** Minute of the "now" line; null when not live. */
  now: number | null;
  /** The minutes drawn (0..upto-1), sorted; row m is the minute that ends at chart point m + 1. */
  rows: MinuteRow[];
  updates: MetaUpdate[];
  /** Chart minute where the "Projected" band starts (the newest update); null when no minute is projected. */
  projectedFrom: number | null;
  /** 'split' draws the stacked split; 'none' / 'unavailable' say why only all views are drawn. */
  splitState: 'split' | 'none' | 'unavailable';
  postedAt: number;
  /** Time of the newest Meta update, or null if none arrived since posting. */
  lastUpdateAt: number | null;
  /** Time of the newest ratio update the projected minutes use (the band starts here); null when nothing is projected. */
  splitAt: number | null;
}

export interface HeroModel {
  live: boolean;
  heading: string;
  waiting: boolean;
  ratio: number | null;
  chip: { text: string; tone: 'up' | 'down' } | null;
  chart: FirstHourSeries | null;
}

/** The detail's usual curve as age/views points. */
function usualPoints(detail: PostDetail): { ageMin: number; views: number }[] | null {
  const u = detail.usual;
  return u ? u.ages.map((ageMin, i) => ({ ageMin, views: u.views[i] })) : null;
}

/** The usual curve at ages 0..upto, one value per minute; stops where the curve ends. Null without a usual curve. */
function usualAt(detail: PostDetail, upto: number): number[] | null {
  const pts = usualPoints(detail);
  if (!pts) return null;
  const out: number[] = [];
  for (let m = 0; m <= upto; m++) {
    const v = viewsAtAge(pts, m);
    if (v === null) break;
    out.push(v);
  }
  return out;
}

/**
 * Same basis as the usual curve: absolute cumulative views from the raw points (`viewsCurve`), so the line ends at the
 * headline number's level. The follower band is that total scaled by the cumulative estimated follower share.
 */
function series(post: PostSummary, detail: PostDetail, upto: number, now: number | null): FirstHourSeries {
  const rows = [...detail.minute].sort((a, b) => a.minute - b.minute);
  const shown = rows.filter((r) => r.minute < upto);
  const updates = detail.metaUpdates ?? [];
  const lastUpdateAt = updates.reduce<number | null>((m, u) => (m === null || u.t > m ? u.t : m), null);
  const projected = shown.filter((r) => r.split === 'projected');
  const projectedAt = projected.reduce<number | null>((m, r) => (r.splitUpdateAt !== null && (m === null || r.splitUpdateAt > m) ? r.splitUpdateAt : m), null) ?? lastUpdateAt;
  const projectedFrom =
    projected.length === 0 || projectedAt === null
      ? null
      : Math.min(upto, Math.max(0, Math.ceil((projectedAt - post.postedAt) / 60_000)));
  const split = rows.some((r) => r.estFollower !== null);
  const total = viewsCurve(detail.points, post.postedAt, upto);
  const follower: number[] = [];
  if (split) {
    let cf = 0;
    let cn = 0;
    let i = 0;
    for (let m = 0; m <= upto; m++) {
      while (i < rows.length && rows[i].minute <= m) {
        const r = rows[i++];
        if (r.estFollower === null && r.estNonFollower === null) continue;
        cf += r.estFollower ?? 0;
        cn += r.estNonFollower ?? 0;
      }
      follower.push(cf + cn > 0 ? total[m] * (cf / (cf + cn)) : 0);
    }
  }
  const splitState = split ? 'split' : shown.some((r) => r.split === 'unavailable') ? 'unavailable' : 'none';
  return {
    upto,
    split,
    follower,
    total,
    usual: usualAt(detail, upto),
    now,
    rows: shown,
    updates,
    projectedFrom,
    splitState,
    postedAt: post.postedAt,
    lastUpdateAt,
    splitAt: projectedFrom === null ? null : projectedAt,
  };
}

/** Latest views over the usual value at the latest capture's age; null without a usual curve or past its end. */
function soFarRatio(post: PostSummary, detail: PostDetail | undefined): number | null {
  const views = post.latest?.views;
  const pts = detail ? usualPoints(detail) : null;
  if (views === null || views === undefined || !pts) return null;
  const usual = viewsAtAge(pts, (post.latest!.t - post.postedAt) / 60_000);
  return usual === null || usual <= 0 ? null : views / usual;
}

export function heroModel(post: PostSummary, detail: PostDetail | undefined, now: number): HeroModel {
  const live = now - post.postedAt < LIVE_WINDOW_MS;
  const age = Math.max(0, Math.floor((now - post.postedAt) / 60_000));
  const waiting = post.latest === null;
  const ratio = soFarRatio(post, detail);
  const u = ratio === null ? null : formatUsual(ratio);
  const chip = u
    ? u.atOrAbove
      ? { text: `↑ ${u.text} your usual`, tone: 'up' as const }
      : { text: `${u.text} your usual`, tone: 'down' as const }
    : null;
  const upto = live ? Math.min(age, 60) : 60;
  return {
    live,
    heading: live ? `Live · ${age} min` : 'Latest post',
    waiting,
    ratio,
    chip,
    chart: waiting || !detail ? null : series(post, detail, upto, live ? upto : null),
  };
}
