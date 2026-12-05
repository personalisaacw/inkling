import type { PostDetail, PostSummary } from '../../shared/api-types';
import { viewsCurve } from '../../shared/compare';
import { formatUsual, usualRatio } from '../../shared/usual';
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
}

export interface HeroModel {
  live: boolean;
  heading: string;
  waiting: boolean;
  ratio: number | null;
  chip: { text: string; tone: 'up' | 'down' } | null;
  chart: FirstHourSeries | null;
}

/**
 * Same basis as `usualCurve`: absolute cumulative views from the raw points (`viewsCurve`), so the line ends at the
 * headline number's level. The follower band is that total scaled by the cumulative estimated follower share.
 */
function series(post: PostSummary, detail: PostDetail, upto: number, now: number | null): FirstHourSeries {
  const rows = [...detail.minute].sort((a, b) => a.minute - b.minute);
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
  return { upto, split, follower, total, usual: detail.usualCurve ?? null, now };
}

export function heroModel(post: PostSummary, detail: PostDetail | undefined, now: number): HeroModel {
  const live = now - post.postedAt < LIVE_WINDOW_MS;
  const age = Math.max(0, Math.floor((now - post.postedAt) / 60_000));
  const waiting = post.latest === null;
  const ratio = usualRatio(post.latest?.views, detail?.previous.map((p) => p.values.views) ?? []);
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
