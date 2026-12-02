import type { MediaPoint } from '../../shared/types';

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
