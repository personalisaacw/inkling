export type Quality = 'ok' | 'baseline_missing' | 'no_account_data' | 'gap' | 'overlap';

export interface MediaPoint {
  t: number;
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saved: number | null;
  totalInteractions: number | null;
  follows: number | null;
  profileVisits: number | null;
}

/** Account views by follow type; cumulative since `windowSince`. */
export interface AccountPoint {
  t: number;
  windowSince: number;
  follower: number | null;
  nonFollower: number | null;
}

export interface Baseline {
  followerPerMin: number;
  nonFollowerPerMin: number;
}

export interface MinuteRow {
  minute: number;
  dViews: number;
  dReach: number;
  dInteractions: number;
  dSharesSaves: number;
  estFollower: number | null;
  estNonFollower: number | null;
  quality: Quality;
}

export interface Bucket {
  start: number;
  size: number;
  dViews: number;
  dReach: number;
  dInteractions: number;
}

export interface Traction {
  velocityPerMin: number | null;
  breakoutMinute: number | null;
  nonFollowerShare: number | null;
  sharesSavesPer100Early: number | null;
  sharesSavesPer100Late: number | null;
  reachViewRatio: number | null;
  followsPer1kNonFollower: number | null;
}
