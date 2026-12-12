import { describe, expect, it } from 'vitest';
import {
  accountIntervalMinutes,
  backoffMinutes,
  CAPTURE_END_MIN,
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
    expect(mediaIntervalMinutes(2879)).toBe(60);
    expect(mediaIntervalMinutes(2880)).toBe(60);
    expect(mediaIntervalMinutes(5759)).toBe(60);
    expect(mediaIntervalMinutes(5760)).toBe('final');
    expect(mediaIntervalMinutes(6000)).toBe('final');
    expect(mediaIntervalMinutes(-1)).toBeNull();
  });
});

describe('CAPTURE_END_MIN', () => {
  it('is 96 h', () => expect(CAPTURE_END_MIN).toBe(5760));
  it('keeps 1-minute capture in the first hour', () => expect(mediaIntervalMinutes(59)).toBe(1));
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

describe('commentsIntervalMinutes', () => {
  it('is 5 until hour 12, 60 until hour 96, then null', () => {
    expect(commentsIntervalMinutes(-1)).toBeNull();
    expect(commentsIntervalMinutes(0)).toBe(5);
    expect(commentsIntervalMinutes(719)).toBe(5);
    expect(commentsIntervalMinutes(720)).toBe(60);
    expect(commentsIntervalMinutes(2880)).toBe(60);
    expect(commentsIntervalMinutes(5759)).toBe(60);
    expect(commentsIntervalMinutes(5760)).toBeNull();
    expect(commentsIntervalMinutes(6000)).toBeNull();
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

describe('96 h boundary (5759 / 5760 / 5761)', () => {
  it('is hourly just before, final from 5760 on', () => {
    expect(mediaIntervalMinutes(5759)).toBe(60);
    expect(mediaIntervalMinutes(5760)).toBe('final');
    expect(mediaIntervalMinutes(5761)).toBe('final');
  });
});
