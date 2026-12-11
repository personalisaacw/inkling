import { describe, expect, it, vi } from 'vitest';
import type { GrowthPoint, PostRef } from '../../src/shared/growth';
import { growthOption, markerPoints, readoutText } from '../../src/web/charts/growthOption';
import type { ChartTheme } from '../../src/web/charts/theme';

const theme: ChartTheme = { surface: '#fff', ink: '#111', ink2: '#444', ink3: '#777', line: '#ddd', follower: '#0a0', nonFollower: '#0a8', font: 'sans-serif' };
const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 8, 9);
const pt = (hours: number, followers: number, rebuilt = false): GrowthPoint => ({ t: T0 + hours * H, followers, rebuilt });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const series = (o: any): any[] => o.series;

describe('growthOption', () => {
  it('splits recorded and rebuilt, joining them at the first recorded point', () => {
    const points = [pt(0, 40, true), pt(1, 42, true), pt(2, 44), pt(3, 46)];
    const [rec, reb] = series(growthOption({ points, posts: [], theme, draw: true, range: 'week' }));
    expect(rec.data.map((d: number[]) => d[1])).toEqual([44, 46]);
    expect(reb.data.map((d: number[]) => d[1])).toEqual([40, 42, 44]);
    expect(reb.lineStyle.type).toEqual([6, 5]);
    expect(reb.lineStyle.width).toBe(2);
    expect(rec.lineStyle.width).toBe(3);
  });

  it('draws the dashed line across daily rebuilt points in Week, joined to the first recorded point', () => {
    const day = (n: number, v: number, rebuilt: boolean): GrowthPoint => ({ t: Date.UTC(2026, 11, 1 + n, 20), followers: v, rebuilt });
    const points = [day(0, 40, true), day(1, 42, true), day(2, 44, true), { t: Date.UTC(2026, 11, 4, 1), followers: 45, rebuilt: false }];
    const [, reb] = series(growthOption({ points, posts: [], theme, draw: true, range: 'week' }));
    expect(reb.data.some((d: unknown) => d === null)).toBe(false);
    expect(reb.data.map((d: number[]) => d[1])).toEqual([40, 42, 44, 45]);
  });

  it('has an empty rebuilt series when nothing is rebuilt', () => {
    const [, reb] = series(growthOption({ points: [pt(0, 1), pt(1, 2)], posts: [], theme, draw: true, range: 'week' }));
    expect(reb.data).toEqual([]);
  });

  it('breaks the line with a null across a 3 hour gap in week data', () => {
    const points = [pt(0, 50), pt(1, 51), pt(4, 53), pt(5, 54)];
    const [rec] = series(growthOption({ points, posts: [], theme, draw: true, range: 'week' }));
    expect(rec.data.some((d: unknown) => d === null)).toBe(true);
    expect(rec.data).toHaveLength(5);
  });

  it('does not break hourly data, and breaks daily data only across a missing day', () => {
    const [rec] = series(growthOption({ points: [pt(0, 1), pt(1, 2), pt(2, 3)], posts: [], theme, draw: true, range: 'week' }));
    expect(rec.data.some((d: unknown) => d === null)).toBe(false);
    const day = (n: number, v: number): GrowthPoint => ({ t: Date.UTC(2026, 11, 1 + n, 20), followers: v, rebuilt: false });
    const [m] = series(growthOption({ points: [day(0, 1), day(1, 2), day(3, 4), day(4, 5)], posts: [], theme, draw: true, range: 'month' }));
    expect(m.data.filter((d: unknown) => d === null)).toHaveLength(1);
  });

  it('interpolates the post marker y between neighbouring points', () => {
    const post: PostRef = { id: 'a', postedAt: T0 + 0.5 * H, type: 'reel', thumbnailUrl: null };
    expect(markerPoints([pt(0, 50), pt(1, 54)], [post])).toEqual([[T0 + 0.5 * H, 52]]);
    const o = growthOption({ points: [pt(0, 50), pt(1, 54)], posts: [post], theme, draw: true, range: 'week' });
    const sc = series(o).find((s) => s.type === 'scatter');
    expect(sc.data).toEqual([[T0 + 0.5 * H, 52]]);
    expect(sc.symbolSize).toBe(9);
    expect(sc.silent).toBe(true);
    expect(sc.itemStyle).toMatchObject({ color: '#fff', borderColor: '#111', borderWidth: 1.6 });
  });

  it('shares one marker for posts within 60 minutes and skips posts outside the line', () => {
    const mk = (id: string, at: number): PostRef => ({ id, postedAt: at, type: 'reel', thumbnailUrl: null });
    const out = markerPoints([pt(0, 50), pt(2, 54)], [mk('a', T0 + 0.5 * H), mk('b', T0 + 0.9 * H), mk('c', T0 - H)]);
    expect(out).toHaveLength(1);
  });

  it('pads the y range 8% of the span and labels only the data min and max', () => {
    const o = growthOption({ points: [pt(0, 100), pt(1, 150)], posts: [], theme, draw: true, range: 'week' }) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(o.yAxis.min).toBeCloseTo(96);
    expect(o.yAxis.max).toBeCloseTo(154);
    expect(o.yAxis.axisLabel.show).toBe(false);
    const lines = series(o)[0].markLine.data;
    expect(lines.map((l: { yAxis: number }) => l.yAxis)).toEqual([100, 150]);
  });

  it('x labels sit only at the first and last point', () => {
    const o = growthOption({ points: [pt(0, 1), pt(48, 2)], posts: [], theme, draw: true, range: 'week', tz: 'UTC' }) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(o.xAxis.interval).toBe(48 * H);
    expect(o.xAxis.axisLabel.formatter(T0)).toBe('8 Dec');
    expect(o.xAxis.axisLabel.formatter(T0 + 48 * H)).toBe('Today');
    expect(o.xAxis.axisLabel.formatter(T0 + 10 * H)).toBe('');
  });

  it('turns animation off when draw is false', () => {
    const base = { points: [pt(0, 1), pt(1, 2)], posts: [], theme, range: 'week' as const };
    expect(growthOption({ ...base, draw: false }).animation).toBe(false);
    expect(growthOption({ ...base, draw: true }).animation).toBe(true);
  });
});

describe('readoutText', () => {
  it('shows the date, plus the time for week', () => {
    const p = pt(0, 1204);
    expect(readoutText(p, 'month', 'UTC')).toBe('on 8\u00A0Dec: 1,204 followers');
    expect(readoutText(p, 'week', 'UTC')).toBe('on 8\u00A0Dec, 9 AM: 1,204 followers');
    expect(readoutText(pt(0, 1), 'all', 'UTC')).toBe('on 8\u00A0Dec: 1 follower');
  });

  it('creates one formatter per zone and kind', () => {
    const Real = Intl.DateTimeFormat;
    const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (locale?: string | string[], options?: Intl.DateTimeFormatOptions) {
      return new Real(locale, options);
    } as unknown as typeof Intl.DateTimeFormat);
    try {
      const points = Array.from({ length: 300 }, (_, i) => ({ t: T0 + i * 24 * H, followers: i, rebuilt: false }));
      const opts = { points, posts: [], theme, draw: true, range: 'all' as const, tz: 'America/Toronto' };
      growthOption(opts);
      growthOption(opts);
      expect(spy.mock.calls.length).toBeLessThanOrEqual(2);
    } finally {
      spy.mockRestore();
    }
  });
});
