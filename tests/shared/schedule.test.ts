import { describe, expect, it } from 'vitest';
import {
  accountAnchor,
  accountIntervalMinutes,
  backoffMinutes,
  commentsIntervalMinutes,
  isDue,
  mediaIntervalMinutes,
  pacificMidnight,
  previousPacificMidnight,
  profileIntervalMinutes,
} from '../../src/shared/schedule';

const MIN = 60_000;

describe('mediaIntervalMinutes', () => {
  it('maps age to interval', () => {
    expect(mediaIntervalMinutes(0)).toBe(1);
    expect(mediaIntervalMinutes(59.9)).toBe(1);
    expect(mediaIntervalMinutes(60)).toBe(5);
    expect(mediaIntervalMinutes(719)).toBe(5);
    expect(mediaIntervalMinutes(720)).toBe(60);
    expect(mediaIntervalMinutes(3599)).toBe(60);
    expect(mediaIntervalMinutes(3600)).toBe('final');
    expect(mediaIntervalMinutes(-1)).toBeNull();
  });
});

describe('isDue tolerance', () => {
  it('allows 15s jitter', () => {
    expect(isDue(0, 1, 45_000)).toBe(true);
    expect(isDue(0, 1, 44_000)).toBe(false);
    expect(isDue(null, 1, 0)).toBe(true);
  });
});

describe('account/profile intervals', () => {
  it('account', () => {
    expect(accountIntervalMinutes([30])).toBe(1);
    expect(accountIntervalMinutes([90])).toBe(5);
    expect(accountIntervalMinutes([])).toBe(5);
  });
  it('profile', () => {
    expect(profileIntervalMinutes([30])).toBe(5);
    expect(profileIntervalMinutes([])).toBe(15);
  });
});

describe('accountAnchor', () => {
  const T = Date.UTC(2026, 0, 1, 10, 17);
  it('uses newest post under 720 min old', () => {
    expect(accountAnchor([{ postedAt: T - 5000 * MIN }, { postedAt: T }], T + 100 * MIN)).toBe(T);
  });
  it('floors now to the UTC hour when no recent post', () => {
    const now = T + 800 * MIN;
    expect(accountAnchor([{ postedAt: T }], now)).toBe(Math.floor(now / 3_600_000) * 3_600_000);
  });
});

describe('commentsIntervalMinutes', () => {
  it('is 5 until hour 12, 60 until hour 60, then null', () => {
    expect(commentsIntervalMinutes(-1)).toBeNull();
    expect(commentsIntervalMinutes(0)).toBe(5);
    expect(commentsIntervalMinutes(719)).toBe(5);
    expect(commentsIntervalMinutes(720)).toBe(60);
    expect(commentsIntervalMinutes(3599)).toBe(60);
    expect(commentsIntervalMinutes(3600)).toBeNull();
  });
});

describe('backoffMinutes', () => {
  it('is 5, then 30, then 60 from the third step on', () => {
    expect(backoffMinutes(1)).toBe(5);
    expect(backoffMinutes(2)).toBe(30);
    expect(backoffMinutes(3)).toBe(60);
    expect(backoffMinutes(9)).toBe(60);
  });
});

describe('pacificMidnight', () => {
  it('finds the PST midnight of the containing day', () => {
    expect(pacificMidnight(Date.UTC(2026, 11, 6, 7, 38))).toBe(Date.UTC(2026, 11, 5, 8, 0));
    expect(pacificMidnight(Date.UTC(2026, 11, 6, 8, 0))).toBe(Date.UTC(2026, 11, 6, 8, 0));
  });

  it('finds the PDT midnight in summer', () => {
    expect(pacificMidnight(Date.UTC(2026, 6, 15, 12, 0))).toBe(Date.UTC(2026, 6, 15, 7, 0));
  });

  it('handles the DST start day (23 hours)', () => {
    expect(pacificMidnight(Date.UTC(2026, 2, 8, 9, 30))).toBe(Date.UTC(2026, 2, 8, 8, 0));
    expect(pacificMidnight(Date.UTC(2026, 2, 8, 12, 0))).toBe(Date.UTC(2026, 2, 8, 8, 0));
  });

  it('handles the DST end day (25 hours)', () => {
    expect(pacificMidnight(Date.UTC(2026, 10, 1, 8, 30))).toBe(Date.UTC(2026, 10, 1, 7, 0));
    expect(pacificMidnight(Date.UTC(2026, 10, 1, 15, 0))).toBe(Date.UTC(2026, 10, 1, 7, 0));
  });

  it('previousPacificMidnight steps back one Pacific day across DST', () => {
    expect(previousPacificMidnight(Date.UTC(2026, 2, 9, 7, 0))).toBe(Date.UTC(2026, 2, 8, 8, 0));
    expect(previousPacificMidnight(Date.UTC(2026, 10, 2, 8, 0))).toBe(Date.UTC(2026, 10, 1, 7, 0));
  });
});
