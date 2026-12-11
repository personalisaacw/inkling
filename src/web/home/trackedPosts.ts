import type { PostSummary } from '../../shared/api-types';

/**
 * The posts Home tracks: every post still being tracked (status not 'complete'), newest first. When all are
 * complete, just the newest post; empty when there are none. Never mutates its input.
 */
export function trackedPosts(posts: PostSummary[]): PostSummary[] {
  const sorted = [...posts].sort((a, b) => b.postedAt - a.postedAt);
  if (sorted.length === 0) return [];
  const tracking = sorted.filter((p) => p.status !== 'complete');
  return tracking.length > 0 ? tracking : [sorted[0]];
}
