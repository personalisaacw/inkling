export type Quality = 'ok' | 'baseline_missing' | 'gap' | 'overlap';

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

export type SplitSource = 'measured' | 'projected' | 'none' | 'unavailable';

/** One Meta batch: account deltas over [from, t). `share` is the non-follower share applied (null when no delta). */
export interface MetaUpdate {
  t: number;
  from: number;
  follower: number;
  nonFollower: number;
  share: number | null;
}

/** Estimated split of the views gained between two consecutive captures after the first hour. */
export interface SplitInterval {
  fromT: number;
  toT: number;
  estFollower: number | null;
  estNonFollower: number | null;
  split: SplitSource;
  splitUpdateAt: number | null;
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
  split: SplitSource;
  splitUpdateAt: number | null;
}

export interface Bucket {
  start: number;
  size: number;
  dViews: number;
  dReach: number;
  dInteractions: number;
}

export interface Traction {
  breakoutMinute: number | null;
  nonFollowerShare: number | null;
  reachViewRatio: number | null;
  followsPer1kNonFollower: number | null;
}
