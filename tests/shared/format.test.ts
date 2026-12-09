import { describe, expect, it } from 'vitest';
import { formatAbsolute, formatCompact, formatEstimate, formatExact, formatPercent, formatRelative } from '../../src/web/format';

describe('formatEstimate', () => {
  it('formats null, zero, sub-one and rounded estimates', () => {
    expect(formatEstimate(null)).toBe('–');
    expect(formatEstimate(0)).toBe('0');
    expect(formatEstimate(-3)).toBe('0');
    expect(formatEstimate(0.4)).toBe('<1');
    expect(formatEstimate(0.99)).toBe('<1');
    expect(formatEstimate(1.4)).toBe('~1');
    expect(formatEstimate(523.6)).toBe('~524');
    expect(formatEstimate(1234)).toBe('~1,234');
  });
});

describe('formatCompact', () => {
  it('formats small, thousand and million values', () => {
    expect(formatCompact(0)).toBe('0');
    expect(formatCompact(999)).toBe('999');
    expect(formatCompact(1000)).toBe('1K');
    expect(formatCompact(12_400)).toBe('12.4K');
    expect(formatCompact(125_000)).toBe('125K');
    expect(formatCompact(2_300_000)).toBe('2.3M');
  });
  it('shows a dash for null', () => {
    expect(formatCompact(null)).toBe('–');
  });
});

describe('formatExact', () => {
  it('uses grouping separators', () => {
    expect(formatExact(12_345)).toBe('12,345');
    expect(formatExact(null)).toBe('No data');
  });
});

describe('formatPercent', () => {
  it('rounds a 0-1 share to a whole percent', () => {
    expect(formatPercent(0.624)).toBe('62%');
    expect(formatPercent(null)).toBe('–');
  });
});

describe('formatRelative', () => {
  const now = 1_000_000_000_000;
  const min = 60_000;
  it('describes elapsed time', () => {
    expect(formatRelative(now - 20_000, now)).toBe('just now');
    expect(formatRelative(now - 23 * min, now)).toBe('23 min ago');
    expect(formatRelative(now - 90 * min, now)).toBe('1 h 30 min ago');
    expect(formatRelative(now - 5 * 60 * min, now)).toBe('5 h ago');
    expect(formatRelative(now - 30 * 60 * min, now)).toBe('1 d ago');
    expect(formatRelative(now - 3 * 24 * 60 * min, now)).toBe('3 d ago');
  });
  it('clamps future timestamps', () => {
    expect(formatRelative(now + 5 * min, now)).toBe('just now');
  });
});

describe('formatAbsolute', () => {
  it('returns a non-empty locale string', () => {
    expect(formatAbsolute(1_000_000_000_000).length).toBeGreaterThan(5);
  });
});
