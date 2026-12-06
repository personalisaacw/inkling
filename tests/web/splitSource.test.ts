import { describe, expect, it } from 'vitest';
import type { MetaUpdate } from '../../src/shared/types';
import { clockTime, splitSourceText, splitTilde } from '../../src/web/charts/splitSource';

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 7, 5, 28);
const at = (m: number) => T0 + m * MIN;
const upd = (from: number, t: number, follower: number, nonFollower: number, share: number | null): MetaUpdate => ({
  from: at(from),
  t: at(t),
  follower,
  nonFollower,
  share,
});
const updates = [upd(-4, 9, 31, 72, 0.7), upd(9, 21, 56, 412, 0.88)];

describe('clockTime', () => {
  it('formats h:mm AM/PM in en-US', () => {
    expect(clockTime(at(0))).toBe(new Date(at(0)).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
    expect(clockTime(at(0))).toMatch(/^\d{1,2}:\d{2}\s[AP]M$/);
  });
});

describe('splitSourceText', () => {
  const now = at(38);
  it('measured', () => {
    const r = splitSourceText({ postedAt: T0, split: 'measured', splitUpdateAt: at(21), updates, now });
    expect(r.badge).toBe('Measured');
    expect(r.badgeTone).toBe('signal');
    expect(r.headline).toBe(`Meta update at ${clockTime(at(21))}`);
    expect(r.note).toBe(
      `Meta counted 468 account views from ${clockTime(at(9))} to ${clockTime(at(21))}, 88% non-follower. Shared across those minutes by each minute's views.`,
    );
  });
  it('projected', () => {
    const r = splitSourceText({ postedAt: T0, split: 'projected', splitUpdateAt: at(21), updates, now });
    expect(r.badge).toBe('Projected');
    expect(r.badgeTone).toBe('neutral');
    expect(r.headline).toBe(`from the ${clockTime(at(21))} update`);
    expect(r.note).toBe("Uses that update's 88% non-follower share. Replaced when Meta reports again, usually within 10–15 min.");
  });
  it('none', () => {
    const r = splitSourceText({ postedAt: T0, split: 'none', splitUpdateAt: null, updates: [], now });
    expect(r).toEqual({
      badge: 'No split yet',
      badgeTone: 'neutral',
      headline: '',
      note: "Waiting for Meta's first account update since posting, usually within 10–15 min.",
    });
  });
  it('unavailable after an update', () => {
    const r = splitSourceText({ postedAt: T0, split: 'unavailable', splitUpdateAt: null, updates, now: at(51) });
    expect(r.badge).toBe('Split unavailable');
    expect(r.badgeTone).toBe('warn');
    expect(r.note).toBe(`Meta hasn't sent follower counts for 30 min (last at ${clockTime(at(21))}). Shown as all views.`);
  });
  it('unavailable counts to the end of the 120 min window for an old post', () => {
    const r = splitSourceText({ postedAt: T0, split: 'unavailable', splitUpdateAt: null, updates, now: at(26 * 60) });
    expect(r.note).toBe(`Meta hasn't sent follower counts for ${120 - 21} min (last at ${clockTime(at(21))}). Shown as all views.`);
  });
  it('unavailable with no update since posting', () => {
    const r = splitSourceText({ postedAt: T0, split: 'unavailable', splitUpdateAt: null, updates: [], now });
    expect(r.note).toBe("Meta hasn't sent follower counts since this post went up.");
  });
  it('mixed', () => {
    const r = splitSourceText({
      postedAt: T0,
      split: 'mixed',
      mix: { measured: 3, projected: 2, none: 0, unavailable: 0 },
      splitUpdateAt: at(21),
      updates,
      now,
    });
    expect(r.badge).toBeNull();
    expect(r.badgeTone).toBeNull();
    expect(r.headline).toBe('Measured 3 min · Projected 2 min');
    expect(r.note).toBe("Hover the 15m view for each minute's source.");
  });
});

describe('splitTilde', () => {
  const mix = (measured: number, projected: number) => ({ measured, projected, none: 0, unavailable: 0 });
  it('prefixes any step with projected minutes, mixed or not', () => {
    expect(splitTilde({ mix: mix(0, 5) })).toBe('~');
    expect(splitTilde({ mix: mix(3, 2) })).toBe('~');
  });
  it('is empty for fully measured steps', () => {
    expect(splitTilde({ mix: mix(5, 0) })).toBe('');
  });
});
