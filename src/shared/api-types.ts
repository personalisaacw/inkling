import type { MetricValues } from './compare';
import type { Pace } from './usual';
import type { Comparison, DayRow, GrowthPoint, GrowthRange, Moment, PostRef } from './growth';
import type { Bucket, MediaPoint, MetaUpdate, MinuteRow, SplitInterval, Traction } from './types';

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

/** A worked-out figure: partial when some hours were missing, soFar while the post is under 2 days old. */
export interface Estimate { value: number; partial: boolean; soFar: boolean }

export interface PostInsight {
  isReel: boolean;
  skipRate: number | null;
  avgWatchMs: number | null;
  lengthMs: number | null;
  /** Where lengthMs came from: read from the video file, or entered by the owner; null when there is no length (or it predates the record). */
  lengthSource: 'file' | 'manual' | null;
  /**
   * Where the Reel's watch values stand: 'tracked' (from the tracked snapshots, or still to come while tracking),
   * 'backfill' (read once after tracking ended), 'notCollected' (finished, a fetch is still to come) or
   * 'notShared' (finished, Instagram gave nothing after 3 tries). null for anything that is not a Reel.
   */
  watchSource: 'tracked' | 'backfill' | 'notCollected' | 'notShared' | null;
  /** When the backfilled watch values were read (epoch ms); null unless watchSource is 'backfill'. */
  backfillAt: number | null;
  views: number | null;
  reach: number | null;
  shares: number | null;
  reposts: number | null;
  totalInteractions: number | null;
  /** Worked out from account profile visits; null when profile_views is unavailable. */
  profileVisits: Estimate | null;
  /** Worked out from follower changes; null without follower or account-view data. */
  newFollowers: Estimate | null;
  /** Instagram's own latest profile visits and follows for this post (null until it reports them; Reels never do). */
  profileVisitsCount: number | null;
  followsCount: number | null;
  /** Medians of the last 10 earlier posts that have the value (3 needed; Reels only for hook and watch). hook is 1 - skip rate; watch is ms. */
  usual: {
    hook: number | null;
    watch: number | null;
    /** Median of avg watch / length over earlier Reels that have both (1 needed, not 3). */
    watchShare: number | null;
    viewsPerAccount: number | null;
    sharesPerReach: number | null;
    interactionsPerReach: number | null;
  };
}

export interface PostDetail {
  post: PostSummary;
  minute: MinuteRow[];
  /** Estimated split per capture interval from the first hour to the 96 h point, oldest first. */
  laterSplit: SplitInterval[];
  /** Meta batches that cover any of minutes 0-59, oldest first; raw account deltas plus the applied share. */
  metaUpdates: MetaUpdate[];
  /** Minutes 60-720, 5-minute buckets. */
  fiveMin: Bucket[];
  /** Minutes 720-5760, 60-minute buckets. */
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
  insight: PostInsight;
  comments: { items: TopComment[]; error: 'permission' | 'other' | null; fetchedAt: number | null };
}

export interface AccountOverview {
  username: string | null;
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
