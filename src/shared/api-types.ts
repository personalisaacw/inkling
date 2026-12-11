import type { MetricValues } from './compare';
import type { Pace } from './usual';
import type { Comparison, DayRow, GrowthPoint, GrowthRange, Moment, PostRef } from './growth';
import type { Bucket, MediaPoint, MetaUpdate, MinuteRow, Traction } from './types';

export interface HealthResponse {
  ok: boolean;
  demo: boolean;
  lastTickAt: number | null;
  lastError: string | null;
  tokenExpiresAt: number | null;
}

export interface PostSummary {
  id: string;
  caption: string | null;
  permalink: string | null;
  thumbnailUrl: string | null;
  mediaProductType: string | null;
  postedAt: number;
  status: string;
  latest: MediaPoint | null;
  captureCount: number;
  gapCount: number;
}

export interface PreviousPost { id: string; postedAt: number; values: MetricValues }
export interface SimilarPost {
  id: string;
  caption: string | null;
  thumbnailUrl: string | null;
  mediaProductType: string | null;
  postedAt: number;
  match: number;
  /** Cumulative views at minutes 0..60 (length 61). */
  curve: number[];
}
export interface TopComment { username: string | null; text: string; likeCount: number; at: number }

export interface PostDetail {
  post: PostSummary;
  minute: MinuteRow[];
  /** Meta batches that cover any of minutes 0-59, oldest first; raw account deltas plus the applied share. */
  metaUpdates: MetaUpdate[];
  /** Minutes 60-720, 5-minute buckets. */
  fiveMin: Bucket[];
  /** Minutes 720-2880, 60-minute buckets. */
  hourly: Bucket[];
  traction: Traction;
  gaps: { expectedAt: number; reason: string }[];
  /** Every snapshot of this post, oldest first. */
  points: MediaPoint[];
  /** Age in minutes of the latest snapshot; null if none. */
  compareAgeMin: number | null;
  /** Up to 15 earlier posts, newest first. */
  previous: PreviousPost[];
  similar: SimilarPost | null;
  /** Median cumulative views of the last 10 earlier posts at each capture-grid age (leading ages only, to where 3+ posts have data); null with fewer than 3. */
  usual: { ages: number[]; views: number[] } | null;
  /** Latest-stretch gain vs the median of earlier posts; null with no captures. */
  pace: Pace | null;
  comments: { items: TopComment[]; error: 'permission' | 'other' | null; fetchedAt: number | null };
}

export interface AccountOverview {
  username: string | null;
  followers: { t: number; count: number }[];
  latestFollowers: number | null;
  mediaCount: number | null;
  recentViews: { follower: number | null; nonFollower: number | null; windowSince: number; asOf: number } | null;
}

export interface RefreshResponse {
  ok: true;
  skipped: boolean;
  newMedia: string[];
  checkedAt: number;
  error: string | null;
}

export type { DaySummary, WeekStatus, WeekSummary } from './goal';
import type { WeekSummary } from './goal';

export interface GoalResponse {
  timeZone: string | null;
  target: number | null;
  pending: { target: number; from: string } | null;
  week: WeekSummary;
  streak: number;
  firstTrackedWeek: string;
}

export interface GoalMonthResponse {
  month: string;
  weeks: WeekSummary[];
  summary: { posts: number; weeksMet: number; weeksCounted: number };
  streak: number;
  firstTrackedWeek: string;
  prev: string | null;
  next: string | null;
}

export interface GoalSaveBody {
  target: number;
  timeZone: string;
}

export interface GrowthResponse {
  now: number;
  range: GrowthRange;
  tz: string;
  enabledRanges: GrowthRange[];
  firstRecordedAt: number | null;
  firstPointAt: number | null;
  rangeStartAt: number | null;
  current: number | null;
  change: number | null;
  comparison: Comparison;
  points: GrowthPoint[];
  posts: PostRef[];
  moments: Moment[];
  days: DayRow[];
  hasRebuilt: boolean;
  homeSummary: { current: number | null; change7d: number | null; sinceStart: boolean };
}
