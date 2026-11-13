import { describe, expect, it } from 'vitest';
import { BACKSTOP_MS, LIVE_MS, detailRefetchInterval } from '../../src/web/refresh';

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
