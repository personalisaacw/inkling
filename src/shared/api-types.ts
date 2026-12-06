import type { MetricValues } from './compare';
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
  /** Minutes 720-3600, 60-minute buckets. */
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
  /** Mean cumulative views at minutes 0..60 across the earlier posts; null with fewer than 3 or no snapshots. */
  usualCurve: number[] | null;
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
