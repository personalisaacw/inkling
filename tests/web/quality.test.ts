import { describe, expect, it } from 'vitest';
import type { MinuteRow, Quality } from '../../src/shared/types';
import {
  QUALITY_FLAG,
  flaggedRanges,
  flagsPresent,
  gapReasonText,
  isWaiting,
  postStatus,
  visibleMinutes,
} from '../../src/web/charts/quality';

const row = (minute: number, quality: Quality): MinuteRow => ({
  minute,
  dViews: 1,
  dReach: 1,
  dInteractions: 0,
  dSharesSaves: 0,
  estFollower: 0.5,
  estNonFollower: 0.5,
  quality,
});
const rows = (qs: Quality[]) => qs.map((q, i) => row(i, q));

describe('flaggedRanges', () => {
  it('returns nothing when every minute is ok', () => {
    expect(flaggedRanges(rows(['ok', 'ok']))).toEqual([]);
  });
  it('merges contiguous minutes with the same flag, half a minute either side', () => {
    const r = flaggedRanges(rows(['ok', 'gap', 'gap', 'ok', 'overlap', 'gap']));
    expect(r).toEqual([
      { quality: 'gap', from: 0.5, to: 2.5 },
      { quality: 'overlap', from: 3.5, to: 4.5 },
      { quality: 'gap', from: 4.5, to: 5.5 },
    ]);
  });
  it('splits a run when the flag changes', () => {
    expect(flaggedRanges(rows(['gap', 'baseline_missing'])).map((x) => x.quality)).toEqual(['gap', 'baseline_missing']);
  });
});

describe('flagsPresent', () => {
  it('lists distinct non-ok flags in legend order', () => {
    expect(flagsPresent(rows(['overlap', 'ok', 'gap', 'overlap']))).toEqual(['gap', 'overlap']);
  });
  it('is empty for clean data', () => {
    expect(flagsPresent(rows(['ok']))).toEqual([]);
  });
});

describe('QUALITY_FLAG wording', () => {
  it('uses plain words', () => {
    expect(QUALITY_FLAG.gap.short).toBe('missed capture');
    expect(QUALITY_FLAG.overlap.short).toBe('another post went live');
    expect(QUALITY_FLAG.no_account_data.short).toBe('no account data');
    expect(QUALITY_FLAG.baseline_missing.short).toBe('no baseline yet');
    expect(QUALITY_FLAG.ok.short).toBe('good data');
  });
});

describe('visibleMinutes', () => {
  it('drops minutes that have not happened yet', () => {
    const all = rows(Array(60).fill('gap') as Quality[]);
    expect(visibleMinutes(all, 10.2).map((r) => r.minute)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
  it('keeps everything for an old post', () => {
    expect(visibleMinutes(rows(['ok', 'ok']), 500)).toHaveLength(2);
  });
});

describe('isWaiting', () => {
  it('is true when there is no snapshot yet', () => {
    expect(isWaiting({ captureCount: 0, latest: null })).toBe(true);
  });
  it('is false once a snapshot exists', () => {
    expect(isWaiting({ captureCount: 3, latest: { t: 1 } as never })).toBe(false);
  });
});

describe('gapReasonText', () => {
  it('explains known reasons in plain words', () => {
    expect(gapReasonText('missed_poll')).toMatch(/missed/i);
    expect(gapReasonText('error:rate_limit')).toMatch(/rate limit/i);
    expect(gapReasonText('error:token')).toMatch(/token/i);
  });
  it('has plain words for every error kind', () => {
    const want: Record<string, RegExp> = {
      unsupported_metric: /metric not available for this post type/i,
      not_found: /post deleted or unavailable/i,
      rate_limit: /rate limited/i,
      permission: /permission missing/i,
      token: /token problem/i,
      other: /Instagram error/i,
    };
    for (const [k, re] of Object.entries(want)) expect(gapReasonText(`error:${k}`)).toMatch(re);
  });
  it('falls back to a readable string for unknown reasons', () => {
    expect(gapReasonText('weird thing')).toBe('Capture failed (weird thing)');
  });
});

describe('postStatus', () => {
  const T = 1_000_000_000_000;
  it('is live for posts under 60 minutes old', () => {
    expect(postStatus({ status: 'tracking', postedAt: T }, T + 59 * 60_000)).toBe('live');
  });
  it('is tracking from 60 minutes on, until complete', () => {
    expect(postStatus({ status: 'tracking', postedAt: T }, T + 60 * 60_000)).toBe('tracking');
    expect(postStatus({ status: 'complete', postedAt: T }, T + 5 * 3_600_000)).toBe('complete');
  });
  it('complete wins even for a young post', () => {
    expect(postStatus({ status: 'complete', postedAt: T }, T + 60_000)).toBe('complete');
  });
});
