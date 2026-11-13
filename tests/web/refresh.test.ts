import { describe, expect, it } from 'vitest';
import type { RefreshResponse } from '../../src/shared/api-types';
import { BACKSTOP_MS, LIVE_MS, detailRefetchInterval, refreshStatusText } from '../../src/web/refresh';

const MIN = 60_000;
const NOW = 1_000_000_000_000;

describe('detailRefetchInterval', () => {
  it('constants', () => {
    expect(BACKSTOP_MS).toBe(900_000);
    expect(LIVE_MS).toBe(60_000);
  });
  it('polls every minute for a brand-new post', () => {
    expect(detailRefetchInterval(NOW, NOW)).toBe(60_000);
  });
  it('polls just under 60 min', () => {
    expect(detailRefetchInterval(NOW - 59.9 * MIN, NOW)).toBe(60_000);
  });
  it('stops at exactly 60 min', () => {
    expect(detailRefetchInterval(NOW - 60 * MIN, NOW)).toBe(false);
  });
  it('does not poll when posted time is unknown', () => {
    expect(detailRefetchInterval(null, NOW)).toBe(false);
  });
});

describe('refreshStatusText', () => {
  const res = (newMedia: string[], checkedAt = NOW): RefreshResponse => ({ ok: true, skipped: false, newMedia, checkedAt, error: null });
  it('is null before any refresh', () => {
    expect(refreshStatusText(undefined, NOW)).toBeNull();
  });
  it('says Updated with a relative time when nothing is new', () => {
    expect(refreshStatusText(res([]), NOW)).toBe('Updated just now');
    expect(refreshStatusText(res([], NOW - 3 * MIN), NOW)).toBe('Updated 3 min ago');
  });
  it('singular for one new post', () => {
    expect(refreshStatusText(res(['a']), NOW)).toBe('Found 1 new post');
  });
  it('plural for several', () => {
    expect(refreshStatusText(res(['a', 'b', 'c']), NOW)).toBe('Found 3 new posts');
  });
});
