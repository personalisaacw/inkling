import { describe, expect, it } from 'vitest';
import {
  addDays,
  countByDay,
  firstTrackedWeek,
  isValidTimeZone,
  localDate,
  monthOfWeek,
  weekStart,
  weekday,
} from '../../src/shared/goal';

const TOR = 'America/Toronto';

describe('localDate', () => {
  it('uses the zone day boundary', () => {
    expect(localDate(Date.UTC(2026, 11, 8, 4, 59), TOR)).toBe('2026-12-07');
    expect(localDate(Date.UTC(2026, 11, 8, 5, 1), TOR)).toBe('2026-12-08');
    expect(localDate(Date.UTC(2026, 11, 7, 11, 30), 'Pacific/Auckland')).toBe('2026-12-08');
  });
  it('handles DST fall-back and spring-forward', () => {
    expect(localDate(Date.UTC(2026, 10, 1, 4, 30), TOR)).toBe('2026-11-01');
    expect(localDate(Date.UTC(2026, 10, 2, 4, 30), TOR)).toBe('2026-11-01');
    expect(localDate(Date.UTC(2026, 2, 29, 23, 30), 'Europe/London')).toBe('2026-03-30');
  });
});

describe('addDays', () => {
  it('does calendar arithmetic', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });
});

describe('weekday / weekStart', () => {
  it('is Monday-based', () => {
    expect(weekday('2026-12-07')).toBe(0);
    expect(weekday('2026-12-13')).toBe(6);
    expect(weekStart('2026-12-10')).toBe('2026-12-07');
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
  });
});

describe('monthOfWeek', () => {
  it('uses the Thursday rule', () => {
    expect(monthOfWeek('2026-11-30')).toBe('2026-12');
    expect(monthOfWeek('2026-11-23')).toBe('2026-11');
    expect(monthOfWeek('2026-12-28')).toBe('2026-12');
  });
});

describe('firstTrackedWeek', () => {
  it('starts the next full week', () => {
    expect(firstTrackedWeek(Date.UTC(2026, 10, 12, 15, 0), TOR)).toBe('2026-11-16');
    expect(firstTrackedWeek(Date.UTC(2026, 10, 16, 5, 0), TOR)).toBe('2026-11-16');
    expect(firstTrackedWeek(Date.UTC(2026, 10, 16, 5, 1), TOR)).toBe('2026-11-23');
  });
});

describe('countByDay', () => {
  it('counts posts per local day', () => {
    const m = countByDay(
      [
        Date.UTC(2026, 11, 8, 15, 0),
        Date.UTC(2026, 11, 8, 16, 0),
        Date.UTC(2026, 11, 8, 20, 0),
        Date.UTC(2026, 11, 10, 15, 0),
      ],
      TOR,
    );
    expect(m.get('2026-12-08')).toBe(3);
    expect(m.get('2026-12-10')).toBe(1);
  });
  it('splits Sunday night and Monday morning', () => {
    const m = countByDay([Date.UTC(2026, 11, 14, 4, 59), Date.UTC(2026, 11, 14, 5, 1)], TOR);
    expect(m.get('2026-12-13')).toBe(1);
    expect(m.get('2026-12-14')).toBe(1);
  });
});

describe('isValidTimeZone', () => {
  it('validates zones', () => {
    expect(isValidTimeZone(TOR)).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});
