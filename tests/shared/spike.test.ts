import { describe, expect, it } from 'vitest';
import { CSV_HEADER, csvRow, nextSpikeState, parseDevVars, parseArgs, type SpikeState } from '../../scripts/spike-lib';

describe('parseDevVars', () => {
  it('parses KEY=VALUE lines, ignoring comments, blanks and quotes', () => {
    const text = '# comment\n\nIG_ACCESS_TOKEN="abc123"\nOTHER=x=y\n  SPACED = val \nBAD LINE\n';
    expect(parseDevVars(text)).toEqual({ IG_ACCESS_TOKEN: 'abc123', OTHER: 'x=y', SPACED: 'val' });
  });
  it('handles CRLF and single quotes', () => {
    expect(parseDevVars("A='1'\r\nB=2\r\n")).toEqual({ A: '1', B: '2' });
  });
});

describe('csvRow', () => {
  it('formats a row in header order with blanks for nulls', () => {
    const row = csvRow({
      t: Date.UTC(2026, 10, 13, 12, 0, 0),
      minutesSincePost: 3,
      media: { views: 10, reach: null, likes: 2, comments: 0, shares: null, saved: 1, totalInteractions: 3, follows: null, profileVisits: 4 },
      follower: 5,
      nonFollower: null,
      followerTypeFollower: null,
      followerTypeNonFollower: null,
      usagePct: 12.5,
    });
    expect(row).toBe('2026-11-13T12:00:00.000Z,3,10,,2,0,,1,3,,4,5,,,,12.5');
    expect(row.split(',').length).toBe(CSV_HEADER.split(',').length);
  });
});

describe('parseArgs', () => {
  it('applies defaults', () => {
    expect(parseArgs([])).toEqual({ media: null, minutes: 90, intervalSec: 60 });
  });
  it('reads flags', () => {
    expect(parseArgs(['--media', '123', '--minutes', '5', '--interval', '10'])).toEqual({ media: '123', minutes: 5, intervalSec: 10 });
  });
  it('rejects bad numbers', () => {
    expect(() => parseArgs(['--minutes', 'abc'])).toThrow();
  });
});

describe('nextSpikeState', () => {
  const fresh: SpikeState = { deadBreakdowns: [], errorSamples: 0 };
  const ok = [
    { call: 'follow_type', error: null },
    { call: 'follower_type', error: null },
    { call: 'media', error: null },
  ] as const;

  it('keeps going after a clean sample', () => {
    expect(nextSpikeState(fresh, [...ok])).toEqual({ state: fresh, stop: null });
  });

  it('stops the whole run on the first token, permission or rate_limit error from any call', () => {
    for (const kind of ['token', 'permission', 'rate_limit'] as const) {
      for (const call of ['follow_type', 'follower_type', 'media'] as const) {
        const r = nextSpikeState(fresh, [{ call, error: kind }]);
        expect(r.stop).toContain(kind);
        expect(r.stop).toContain(call);
      }
    }
  });

  it('stops calling a breakdown name after its first error of any kind, and keeps running', () => {
    const r = nextSpikeState(fresh, [{ call: 'follower_type', error: 'unsupported_metric' }, { call: 'media', error: null }]);
    expect(r.stop).toBeNull();
    expect(r.state.deadBreakdowns).toEqual(['follower_type']);
    const again = nextSpikeState(r.state, [{ call: 'follow_type', error: null }]);
    expect(again.state.deadBreakdowns).toEqual(['follower_type']);
  });

  it('stops after three consecutive samples with any error, and a clean sample resets the count', () => {
    const bad = [{ call: 'media', error: 'other' }] as const;
    let r = nextSpikeState(fresh, [...bad]);
    r = nextSpikeState(r.state, [...bad]);
    expect(r.stop).toBeNull();
    const reset = nextSpikeState(r.state, [...ok]);
    expect(reset.state.errorSamples).toBe(0);
    r = nextSpikeState(r.state, [...bad]);
    expect(r.stop).toContain('3');
  });

  it('does not mutate the state it is given', () => {
    nextSpikeState(fresh, [{ call: 'follow_type', error: 'other' }]);
    expect(fresh).toEqual({ deadBreakdowns: [], errorSamples: 0 });
  });
});
