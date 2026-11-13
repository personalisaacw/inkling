import type { RefreshResponse } from '../shared/api-types';
import { formatRelative } from './format';

/** Safety-net refetch for list-level queries (list, health, overview). Detection itself runs in the cron. */
export const BACKSTOP_MS = 900_000;
/** Detail refetch cadence while a post is young enough to still be moving fast. */
export const LIVE_MS = 60_000;
export const LIVE_WINDOW_MS = 60 * 60_000;

/** A post's detail only auto-refreshes while the post is under 60 minutes old. */
export function detailRefetchInterval(postedAt: number | null, now: number): number | false {
  if (postedAt === null) return false;
  return now - postedAt < LIVE_WINDOW_MS ? LIVE_MS : false;
}

/** Status line shown beside the Refresh button after a successful call. */
export function refreshStatusText(data: RefreshResponse | undefined, now: number): string | null {
  if (!data) return null;
  const n = data.newMedia.length;
  if (n > 0) return `Found ${n} new post${n === 1 ? '' : 's'}`;
  return `Updated ${formatRelative(data.checkedAt, now)}`;
}
