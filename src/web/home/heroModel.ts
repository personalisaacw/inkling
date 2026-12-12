import type { PostDetail, PostSummary } from '../../shared/api-types';
import { type Capture, type Gap, type WindowKey, WINDOWS, WINDOW_ORDER, captures, defaultWindow, findGaps, resample } from '../../shared/viewsSeries';
import { END_TOLERANCE_MIN, formatUsual, viewsAtAge } from '../../shared/usual';
import { CAPTURE_END_MIN } from '../../shared/schedule';
import { LIVE_WINDOW_MS } from '../refresh';

export interface HeroChart {
  caps: Capture[];
  gaps: Gap[];
  usual: PostDetail['usual'];
  win: WindowKey;
  nowAgeMin: number;
}

export interface HeroModel {
  live: boolean;
  heading: string;
  waiting: boolean;
  ratio: number | null;
  chip: { text: string; tone: 'up' | 'down' } | null;
  /** Props for the compact All-view ViewsChart (window picked from the post's age, no chips). */
  chart: HeroChart | null;
}

/** The detail's usual curve as age/views points. */
function usualPoints(detail: PostDetail): { ageMin: number; views: number }[] | null {
  const u = detail.usual;
  return u ? u.ages.map((ageMin, i) => ({ ageMin, views: u.views[i] })) : null;
}

function chart(post: PostSummary, detail: PostDetail, now: number): HeroChart {
  const nowAgeMin = (now - post.postedAt) / 60_000;
  const all = captures(detail.points, detail.minute, post.postedAt);
  // A finished post's line stops where its tracking ended, so pick the smallest window that holds it
  // (a post that ended at 48 h gets the 48 h chart, not a 96 h chart that stops halfway).
  const lastAge = all.length > 0 ? Math.floor(all[all.length - 1].ageMin) : null;
  const ended = detail.post.status === 'complete' && lastAge !== null;
  const win: WindowKey = ended
    ? (WINDOW_ORDER.find((k) => WINDOWS[k].maxMin >= lastAge) ?? '96h')
    : defaultWindow(Math.max(0, nowAgeMin));
  return { caps: resample(all, win), gaps: findGaps(all, nowAgeMin, { ended: detail.post.status === 'complete' }), usual: detail.usual, win, nowAgeMin };
}

/**
 * Latest views over the usual value at the latest capture's age; null without a usual curve. A post that has
 * reached 96 h is read at its 96 h point (the clamped capture, at exactly 5760), never its later captures; a
 * finished post that ended earlier is read at its own last capture. The usual curve stops where earlier posts
 * stop, so a finished post's capture within END_TOLERANCE_MIN past its last age (2880.4 against 2880) reads at that last age.
 */
function soFarRatio(post: PostSummary, detail: PostDetail | undefined): number | null {
  const pts = detail ? usualPoints(detail) : null;
  if (!post.latest || !pts) return null;
  let views = post.latest.views;
  let age = (post.latest.t - post.postedAt) / 60_000;
  if (age >= CAPTURE_END_MIN && detail) {
    const end = captures(detail.points, detail.minute, post.postedAt).at(-1);
    if (end) {
      views = end.views;
      age = end.ageMin;
    }
  }
  if (views === null || views === undefined) return null;
  const lastUsualAge = pts[pts.length - 1].ageMin;
  const readAge = Math.min(age, CAPTURE_END_MIN);
  // Only a finished post is read at the usual's last age when it ended a little past it; a live post keeps the strict rule.
  const tolerated = post.status === 'complete' && readAge > lastUsualAge && readAge - lastUsualAge <= END_TOLERANCE_MIN;
  const usual = viewsAtAge(pts, tolerated ? lastUsualAge : readAge);
  return usual === null || usual <= 0 ? null : views / usual;
}

export function heroModel(
  post: PostSummary,
  detail: PostDetail | undefined,
  now: number,
  opts: { latest?: boolean } = {},
): HeroModel {
  const { latest = true } = opts;
  const live = now - post.postedAt < LIVE_WINDOW_MS;
  const age = Math.max(0, Math.floor((now - post.postedAt) / 60_000));
  const waiting = post.latest === null;
  const ratio = soFarRatio(post, detail);
  const u = ratio === null ? null : formatUsual(ratio);
  const chip = u
    ? u.atOrAbove
      ? { text: `↑ ${u.text} your usual`, tone: 'up' as const }
      : { text: `↓ ${u.text} your usual`, tone: 'down' as const }
    : null;
  return {
    live,
    heading: live ? `Live · ${age} min` : latest ? 'Latest post' : 'Tracking',
    waiting,
    ratio,
    chip,
    chart: waiting || !detail ? null : chart(post, detail, now),
  };
}
