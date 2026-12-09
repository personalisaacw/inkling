import { describe, expect, it, vi } from 'vitest';
import { findGaps, resample, type Capture, type Gap } from '../../src/shared/viewsSeries';
import type { ChartTheme } from '../../src/web/charts/theme';
import { plotGeometry, plotMapper, viewsOption, yMaxFor } from '../../src/web/charts/viewsOption';

const theme: ChartTheme = { surface: '#141B29', ink: '#EEF2F8', ink2: '#AAB4C5', ink3: '#8390A5', line: '#253046', follower: '#A5B4FC', nonFollower: '#2DD4BF', font: 'sans-serif' };
const cap = (ageMin: number, views: number, over: Partial<Capture> = {}): Capture => ({
  ageMin,
  t: 1_000_000 + ageMin * 60_000,
  views,
  follower: null,
  nonFollower: null,
  projected: false,
  splitUpdateAt: null,
  ...over,
});
const withSplit = (ageMin: number, views: number, over: Partial<Capture> = {}) => cap(ageMin, views, { follower: views * 0.1, nonFollower: views * 0.9, ...over });
const usual = { ages: [0, 15, 30, 45, 60], views: [0, 100, 200, 300, 400] };

// Node has no document; the stripe pattern needs a canvas, so give it a stub.
const fakeCanvas = { width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) };
vi.stubGlobal('document', { createElement: () => fakeCanvas });

type S = {
  type?: string;
  data?: unknown[];
  showSymbol?: boolean;
  symbolSize?: number;
  lineStyle?: { width?: number; type?: unknown };
  areaStyle?: unknown;
  markArea?: { data: unknown[] };
  smooth?: unknown;
};
const seriesOf = (o: ReturnType<typeof viewsOption>) => (o.series as S[]) ?? [];
const typeIs = (t: number[]) => (s: S) => JSON.stringify(s.lineStyle?.type) === JSON.stringify(t);
const lens = (s: S[]) => s.map((x) => (x.data as unknown[]).length);

function build(over: Partial<Parameters<typeof viewsOption>[0]> = {}) {
  const caps = over.caps ?? [0, 3, 6, 9, 12, 15, 18].map((m) => cap(m, m * 10));
  const gaps = over.gaps ?? findGaps(caps, 18);
  return viewsOption({ view: 'all', win: '1h', caps, gaps, usual, nowAgeMin: 18, theme, draw: true, ...over });
}

describe('viewsOption, All view', () => {
  it('draws one dashed 6 5 usual line spanning the window', () => {
    const u = seriesOf(build()).filter(typeIs([6, 5]));
    expect(u).toHaveLength(1);
    const xs = (u[0].data as number[][]).map((d) => d[0]);
    expect(xs[0]).toBe(0);
    expect(xs[xs.length - 1]).toBe(60);
    expect(u[0].lineStyle?.width).toBe(2);
    expect(u[0].smooth).toBe(false);
  });
  it('has one 3px line per contiguous run, without dots', () => {
    const caps = [cap(0, 0), cap(3, 30), cap(6, 60), cap(30, 300), cap(33, 330), cap(36, 360)];
    const gaps: Gap[] = [{ fromMin: 6, toMin: 30, live: false }];
    const runs = seriesOf(build({ caps, gaps, nowAgeMin: 36 })).filter((s) => s.lineStyle?.width === 3);
    expect(runs).toHaveLength(2);
    expect(runs.every((s) => s.showSymbol === false)).toBe(true);
    expect(runs.every((s) => s.smooth === false)).toBe(true);
  });
  it('draws a single-capture run as a 6px dot', () => {
    // Intentional: a line needs two points, so a lone capture would be invisible without a dot.
    const runs = seriesOf(build({ caps: [cap(0, 0)], gaps: [], nowAgeMin: 0 })).filter((s) => s.lineStyle?.width === 3);
    expect(runs).toHaveLength(1);
    expect(runs[0].showSymbol).toBe(true);
    expect(runs[0].symbolSize).toBe(6);
  });
  it('joins each past gap with a dotted 2 4 bridge between the bounding captures', () => {
    const caps = [cap(0, 0), cap(3, 30), cap(6, 60), cap(30, 300), cap(33, 330)];
    const gaps: Gap[] = [{ fromMin: 6, toMin: 30, live: false }];
    const bridges = seriesOf(build({ caps, gaps, nowAgeMin: 33 })).filter(typeIs([2, 4]));
    expect(bridges).toHaveLength(1);
    expect(bridges[0].data).toEqual([[6, 60], [30, 300]]);
    expect(bridges[0].lineStyle?.width).toBe(2);
  });
  it('has no bridge for a live gap', () => {
    const caps = [cap(0, 0), cap(3, 30), cap(6, 60)];
    const gaps: Gap[] = [{ fromMin: 6, toMin: 40, live: true }];
    expect(seriesOf(build({ caps, gaps, nowAgeMin: 40 })).filter(typeIs([2, 4]))).toHaveLength(0);
  });
  it('has one striped markArea per gap and labels only the live one', () => {
    const caps = [cap(0, 0), cap(3, 30), cap(6, 60), cap(30, 300), cap(33, 330)];
    const gaps: Gap[] = [{ fromMin: 6, toMin: 30, live: false }, { fromMin: 33, toMin: 50, live: true }];
    const m = seriesOf(build({ caps, gaps, nowAgeMin: 50 })).find((s) => s.markArea)!.markArea!.data as {
      itemStyle?: { color?: { repeat?: string } };
      label?: { show?: boolean; formatter?: string };
      xAxis?: number;
    }[][];
    expect(m).toHaveLength(2);
    expect(m[0][0].itemStyle?.color?.repeat).toBe('repeat');
    expect(m[0][0].label?.show).toBe(false);
    expect(m[1][0].label).toMatchObject({ show: true, formatter: 'No data yet' });
    expect([m[1][0].xAxis, m[1][1].xAxis]).toEqual([33, 50]);
  });
  it('ends a live gap with a single 7px dot at the last capture', () => {
    const caps = [cap(0, 0), cap(3, 30), cap(6, 60)];
    const gaps: Gap[] = [{ fromMin: 6, toMin: 40, live: true }];
    const dots = seriesOf(build({ caps, gaps, nowAgeMin: 40 })).filter((s) => s.symbolSize === 7);
    expect(dots).toHaveLength(1);
    expect(dots[0].data).toEqual([[6, 60]]);
  });
  it('has no area fill on any series', () => {
    expect(seriesOf(build()).some((s) => s.areaStyle)).toBe(false);
  });
  it('has no usual line without usual data', () => {
    expect(seriesOf(build({ usual: null })).filter(typeIs([6, 5]))).toHaveLength(0);
  });
});

describe('viewsOption, split view origin (M9)', () => {
  it('starts both split lines at (0, 0) when the first capture is later', () => {
    const caps = [2, 5, 8, 11].map((m) => withSplit(m, m * 10));
    const s = seriesOf(build({ view: 'split', caps, gaps: [] })).filter((x) => x.lineStyle?.width === 3);
    expect(s).toHaveLength(2);
    for (const line of s) expect((line.data as number[][])[0]).toEqual([0, 0]);
  });
  it('adds no origin when there is no split at all', () => {
    const caps = [2, 5, 8].map((m) => cap(m, m * 10));
    const s = seriesOf(build({ view: 'split', caps, gaps: [] })).filter((x) => x.lineStyle?.width === 3);
    expect(s.every((x) => (x.data as unknown[]).length === 0 || (x.data as number[][])[0][0] !== 0)).toBe(true);
  });
});

describe('viewsOption, split view', () => {
  const caps = [0, 3, 6, 9, 12].map((m) => withSplit(m, m * 10));
  it('has no usual series and two 3px lines', () => {
    const s = seriesOf(build({ view: 'split', caps, gaps: [] }));
    expect(s.filter(typeIs([6, 5]))).toHaveLength(0);
    expect(s.filter((x) => x.lineStyle?.width === 3)).toHaveLength(2);
  });
  it('draws projected stretches as separate dashed 6 4 series', () => {
    const c = [withSplit(0, 0), withSplit(3, 30), withSplit(6, 60, { projected: true }), withSplit(9, 90, { projected: true }), withSplit(12, 120, { projected: true })];
    const s = seriesOf(build({ view: 'split', caps: c, gaps: [] }));
    const dashed = s.filter(typeIs([6, 4]));
    expect(dashed).toHaveLength(2); // one per line
    expect(lens(dashed)).toEqual([4, 4]); // each joins from the last measured point
    expect(s.filter((x) => x.lineStyle?.width === 3 && !typeIs([6, 4])(x))).toHaveLength(2);
  });
  it('breaks the line where there is no split yet', () => {
    const c = [withSplit(0, 0), withSplit(3, 30), cap(6, 60), cap(9, 90), withSplit(12, 120)];
    const solid = seriesOf(build({ view: 'split', caps: c, gaps: [] })).filter((x) => x.lineStyle?.width === 3);
    expect(lens(solid).sort()).toEqual([1, 1, 2, 2]);
  });
});

describe('axes and geometry', () => {
  it('y max is 1.12 times the largest value on screen, with two splits', () => {
    const y = build().yAxis as { max: number; splitNumber: number };
    // the usual line reaches 400 at 60 min, above this post's 180
    expect(y.max).toBeCloseTo(400 * 1.12, 6);
    expect(y.splitNumber).toBe(2);
  });
  it('includes this post when it is the larger', () => {
    const caps = [cap(0, 0), cap(3, 3000)];
    expect((build({ caps, gaps: [] }).yAxis as { max: number }).max).toBeCloseTo(3000 * 1.12, 6);
  });
  it('yMaxFor matches the option', () => {
    const input = { view: 'all' as const, win: '1h' as const, caps: [cap(0, 0), cap(3, 3000)], usual };
    expect(yMaxFor(input)).toBeCloseTo(3360, 6);
  });
  it('yMaxFor uses follower and non-follower on the split view', () => {
    const caps = [withSplit(0, 0), withSplit(3, 1000)];
    expect(yMaxFor({ view: 'split', win: '1h', caps, usual })).toBeCloseTo(900 * 1.12, 6);
  });
  it('grid uses plotGeometry', () => {
    const g = plotGeometry(390, 230, false);
    expect(build({ compact: false }).grid).toMatchObject(g);
    expect(g.left + g.right).toBeLessThan(390);
  });
  it('plotMapper maps age and value into the plot box', () => {
    const m = plotMapper(390, 230, false, 60, 500);
    const g = plotGeometry(390, 230, false);
    expect(m.x(0)).toBe(g.left);
    expect(m.x(60)).toBe(390 - g.right);
    expect(m.y(0)).toBe(230 - g.bottom);
    expect(m.y(500)).toBe(g.top);
    expect(m.age(g.left)).toBe(0);
  });
  it('animates only when asked to draw', () => {
    expect(build({ draw: true })).toMatchObject({ animation: true, animationDuration: 600 });
    expect(build({ draw: false })).toMatchObject({ animation: false });
  });
  it('plots the resampled captures', () => {
    const caps = Array.from({ length: 40 }, (_, i) => cap(i, i * 5));
    const run = seriesOf(build({ caps, gaps: [], win: '15m' })).find((s) => s.lineStyle?.width === 3)!;
    expect(lens([run])[0]).toBe(resample(caps, '15m').length);
  });
});

describe('viewsOption, split view with a late split', () => {
  it('draws no origin point or single-point origin series when the first capture has no split', () => {
    const caps = [cap(3, 30), cap(6, 60), cap(9, 90), cap(12, 120, { follower: 10, nonFollower: 40 }), cap(15, 150, { follower: 12, nonFollower: 50 })];
    const s = seriesOf(build({ view: 'split', caps, gaps: findGaps(caps, 15), nowAgeMin: 15 }));
    const lines = s.filter((x) => x.lineStyle?.width === 3);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect((l.data as number[][]).some((d) => d[0] === 0 && d[1] === 0)).toBe(false);
    expect(s.filter((x) => (x.data as number[][]).length === 1 && (x.data as number[][])[0][0] === 0)).toHaveLength(0);
  });
});

describe('viewsOption, split gap band', () => {
  const caps = [0, 3, 6, 9, 12].map((m) => cap(m, m * 10));
  type Band = { itemStyle?: { color?: { repeat?: string } }; label?: { show?: boolean; formatter?: string }; xAxis?: number }[][];
  const bands = (o: ReturnType<typeof viewsOption>) => (seriesOf(o).find((s) => s.markArea)?.markArea?.data as Band | undefined) ?? [];
  const run = (view: 'all' | 'split', splitGap: Gap | null) => build({ view, caps, gaps: [], nowAgeMin: 12, splitGap });
  it('draws a labelled striped band for a live split gap in the split view', () => {
    const m = bands(run('split', { fromMin: 0, toMin: 12, live: true }));
    expect(m).toHaveLength(1);
    expect(m[0][0].itemStyle?.color?.repeat).toBe('repeat');
    expect(m[0][0].label).toMatchObject({ show: true, formatter: 'No split yet' });
    expect([m[0][0].xAxis, m[0][1].xAxis]).toEqual([0, 12]);
  });
  it('draws a past split gap without a label and without a dotted bridge', () => {
    const o = run('split', { fromMin: 0, toMin: 40.33, live: false });
    const m = bands(o);
    expect(m).toHaveLength(1);
    expect(m[0][0].label?.show).toBe(false);
    expect([m[0][0].xAxis, m[0][1].xAxis]).toEqual([0, 40.33]);
    expect(seriesOf(o).filter(typeIs([2, 4]))).toHaveLength(0);
  });
  it('clips the band to the window', () => {
    const m = bands(build({ view: 'split', win: '15m', caps, gaps: [], nowAgeMin: 12, splitGap: { fromMin: 0, toMin: 40, live: false } }));
    expect(m[0][1].xAxis).toBe(15);
  });
  it('never draws it in the All view', () => {
    expect(bands(run('all', { fromMin: 0, toMin: 12, live: true }))).toHaveLength(0);
  });
  it('draws nothing without a split gap', () => {
    expect(bands(run('split', null))).toHaveLength(0);
  });
});
