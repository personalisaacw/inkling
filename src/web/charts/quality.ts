import type { MediaPoint, MinuteRow, Quality } from '../../shared/types';

/** Plain-words wording for each minute quality flag. */
export const QUALITY_FLAG: Record<Quality, { short: string; long: string }> = {
  ok: { short: 'good data', long: 'Views and the follower split are both measured.' },
  gap: { short: 'missed capture', long: 'We did not capture this minute, so its numbers are folded into the next one.' },
  overlap: {
    short: 'another post went live',
    long: 'Another post went live, so account-wide numbers no longer belong to this post alone.',
  },
  no_account_data: { short: 'no account data', long: 'No account-wide numbers for this minute, so the follower split is unknown.' },
  baseline_missing: {
    short: 'no baseline yet',
    long: 'No pre-post baseline, so the split includes your normal background traffic.',
  },
};

/** Order flags appear in the legend. */
export const FLAG_ORDER: Exclude<Quality, 'ok'>[] = ['gap', 'overlap', 'no_account_data', 'baseline_missing'];

export interface FlaggedRange {
  quality: Exclude<Quality, 'ok'>;
  /** Axis positions (half a minute either side, so bands touch their points). */
  from: number;
  to: number;
}

/** Contiguous runs of the same non-ok quality. */
export function flaggedRanges(rows: MinuteRow[]): FlaggedRange[] {
  const out: FlaggedRange[] = [];
  let cur: FlaggedRange | null = null;
  for (const r of rows) {
    if (r.quality === 'ok') {
      cur = null;
      continue;
    }
    if (cur && cur.quality === r.quality && cur.to === r.minute - 0.5) {
      cur.to = r.minute + 0.5;
    } else {
      cur = { quality: r.quality, from: r.minute - 0.5, to: r.minute + 0.5 };
      out.push(cur);
    }
  }
  return out;
}

export function flagsPresent(rows: MinuteRow[]): Exclude<Quality, 'ok'>[] {
  const seen = new Set(rows.map((r) => r.quality));
  return FLAG_ORDER.filter((q) => seen.has(q));
}

/** Minutes that have already happened (the API returns all 60 even for a young post). */
export function visibleMinutes(rows: MinuteRow[], ageMin: number): MinuteRow[] {
  return rows.filter((r) => r.minute <= ageMin);
}

export function isWaiting(post: { captureCount: number; latest: MediaPoint | null }): boolean {
  return post.captureCount === 0 || post.latest === null;
}

export function gapReasonText(reason: string): string {
  if (reason === 'missed_poll') return 'Missed capture: the collector did not run on time';
  if (reason.startsWith('error:')) {
    switch (reason.slice(6)) {
      case 'unsupported_metric':
        return 'Metric not available for this post type';
      case 'not_found':
        return 'Post deleted or unavailable';
      case 'rate_limit':
        return 'Rate limited by Instagram';
      case 'permission':
        return 'Permission missing';
      case 'token':
        return 'Token problem';
      case 'other':
        return 'Instagram error';
    }
  }
  return `Capture failed (${reason})`;
}

export type PostStatus = 'live' | 'tracking' | 'complete';

/** Live for the first hour (the minute-by-minute window), neutral "tracking" afterwards, "complete" when done. */
export function postStatus(post: { status: string; postedAt: number }, now: number): PostStatus {
  if (post.status === 'complete') return 'complete';
  return now - post.postedAt < 60 * 60_000 ? 'live' : 'tracking';
}
