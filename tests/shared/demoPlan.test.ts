import { describe, expect, it } from 'vitest';
import { demoPlan } from '../../scripts/demoPlan';
import { isBreakout } from '../../src/shared/demoCurves';

const DEFAULT_ROWS = [
  [30, 7, 'REELS', 'Behind the scenes of this week’s shoot'],
  [60, 9, 'REELS', '3 things I wish I knew before starting out'],
  [4.5 * 24, 14, 'FEED', 'Sunday reset: slow morning, strong coffee'],
  [6 * 24, 21, 'REELS', 'POV: Monday morning with a deadline'],
  [8 * 24, 5, 'FEED', 'Quick tip that saved me hours this week'],
  [10 * 24, 11, 'REELS', 'Day in my life as a full-time creator'],
  [12 * 24, 20, 'FEED', 'New desk setup, same chaos'],
  [13.5 * 24, 13, 'REELS', 'Testing the viral trend so you do not have to'],
  [7 * 24, 4, 'FEED', 'Weekend market haul: what I actually bought'],
] as const;

describe('demoPlan', () => {
  it('default plan is unchanged', () => {
    const expected = DEFAULT_ROWS.map(([ageH, seed, type, caption], i) => ({ ageH: ageH + (i % 3) * 0.37, seed, type, caption }));
    expect(demoPlan('default')).toEqual(expected);
    expect(demoPlan('default')[0]).toMatchObject({ ageH: 30, caption: 'Behind the scenes of this week’s shoot' });
  });

  it('live plan puts the newest post mid-first-hour', () => {
    const live = demoPlan('live');
    const minutes = live[0]!.ageH * 60;
    expect(minutes).toBeGreaterThanOrEqual(30);
    expect(minutes).toBeLessThanOrEqual(45);
    expect(live.slice(1)).toEqual(demoPlan('default'));
  });

  it('live newest post is a Reel with a seed that breaks out', () => {
    const newest = demoPlan('live')[0]!;
    expect(newest.type).toBe('REELS');
    expect(isBreakout(newest.seed)).toBe(true);
  });
});
