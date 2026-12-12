import type { PostSummary } from '../../shared/api-types';

/** Home shows a card only for a post in its first two days; older ones stay reachable through Posts. */
export const HOME_CARD_MAX_AGE_MIN = 2880;

/**
 * The posts Home tracks: every post still being tracked (status not 'complete') and under HOME_CARD_MAX_AGE_MIN
 * old, newest first. When none qualify, just the newest post; empty when there are none. Never mutates its input.
 */
export function trackedPosts(posts: PostSummary[], now: number = Date.now()): PostSummary[] {
  const sorted = [...posts].sort((a, b) => b.postedAt - a.postedAt);
  if (sorted.length === 0) return [];
  const tracking = sorted.filter((p) => p.status !== 'complete' && (now - p.postedAt) / 60_000 < HOME_CARD_MAX_AGE_MIN);
  return tracking.length > 0 ? tracking : [sorted[0]];
}
