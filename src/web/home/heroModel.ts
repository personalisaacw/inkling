import type { PostDetail, PostSummary } from '../../shared/api-types';
import { usualRatio } from '../../shared/usual';
import { LIVE_WINDOW_MS } from '../refresh';

export interface FirstHourSeries {
  /** Last minute drawn: min(age, 60), or 60 when not live. */
  upto: number;
  /** False means one 'All views' line. */
  split: boolean;
  /** Cumulative follower views, length upto+1 (empty if !split). */
  follower: number[];
  /** Cumulative total views (follower + non-follower, or dViews when !split). */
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

function series(detail: PostDetail, upto: number, now: number | null): FirstHourSeries {
  const rows = [...detail.minute].sort((a, b) => a.minute - b.minute);
  const split = rows.some((r) => r.estFollower !== null);
  const follower: number[] = [];
  const total: number[] = [];
  let f = 0;
  let t = 0;
  let i = 0;
  for (let m = 0; m <= upto; m++) {
    while (i < rows.length && rows[i].minute <= m) {
      const r = rows[i++];
      const fo = r.estFollower ?? 0;
      f += fo;
      // A row with no split at all still has real views: count them in total so it never undercounts.
      const unsplit = r.estFollower === null && r.estNonFollower === null;
      t += split && !unsplit ? fo + (r.estNonFollower ?? 0) : (r.dViews ?? 0);
    }
    total.push(t);
    if (split) follower.push(f);
  }
  return { upto, split, follower, total, usual: detail.usualCurve ?? null, now };
}

export function heroModel(post: PostSummary, detail: PostDetail | undefined, now: number): HeroModel {
  const live = now - post.postedAt < LIVE_WINDOW_MS;
  const age = Math.max(0, Math.floor((now - post.postedAt) / 60_000));
  const waiting = post.latest === null;
  const ratio = usualRatio(post.latest?.views, detail?.previous.map((p) => p.values.views) ?? []);
  const chip =
    ratio === null
      ? null
      : ratio >= 1
        ? { text: `↑ ${ratio.toFixed(1)}× your usual`, tone: 'up' as const }
        : { text: `${ratio.toFixed(1)}× your usual`, tone: 'down' as const };
  const upto = live ? Math.min(age, 60) : 60;
  return {
    live,
    heading: live ? `Live · ${age} min` : 'Latest post',
    waiting,
    ratio,
    chip,
    chart: waiting || !detail ? null : series(detail, upto, live ? upto : null),
  };
}
