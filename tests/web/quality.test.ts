import { describe, expect, it } from 'vitest';
import { gapReasonText, isWaiting, postStatus } from '../../src/web/charts/quality';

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
