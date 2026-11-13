import type { Bucket, MediaPoint, MinuteRow, Traction } from './types';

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

export interface PostDetail {
  post: PostSummary;
  minute: MinuteRow[];
  /** Minutes 60-720, 5-minute buckets. */
  fiveMin: Bucket[];
  /** Minutes 720-3600, 60-minute buckets. */
  hourly: Bucket[];
  traction: Traction;
  gaps: { expectedAt: number; reason: string }[];
}

export interface AccountOverview {
  username: string | null;
  followers: { t: number; count: number }[];
  latestFollowers: number | null;
  mediaCount: number | null;
  recentViews: { follower: number | null; nonFollower: number | null; windowSince: number } | null;
}

export interface RefreshResponse {
  ok: true;
  skipped: boolean;
  newMedia: string[];
  checkedAt: number;
  error: string | null;
}
