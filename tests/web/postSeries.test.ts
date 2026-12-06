import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MetaUpdate, MinuteRow } from '../../src/shared/types';
import { stagePoints } from '../../src/web/chartStages';
import { allViewsSeries, chartAriaLabel, seriesFor, splitMarks, splitYMax } from '../../src/web/charts/postSeries';
import type { ChartTheme } from '../../src/web/charts/theme';

const t: ChartTheme = {
  surface: '#fff',
  ink: '#111',
  ink2: '#333',
  ink3: '#777',
  line: '#ddd',
  follower: '#889',
  nonFollower: '#0a8',
  font: 'sans-serif',
};
const MIN = 60_000;
const POSTED = 1_000_000_000_000;
const row = (minute: number, over: Partial<MinuteRow> = {}): MinuteRow => ({
  minute,
  dViews: 10,
  dReach: 0,
  dInteractions: 0,
  dSharesSaves: 0,
  estFollower: 2,
  estNonFollower: 8,
  quality: 'ok',
  split: 'measured',
  splitUpdateAt: POSTED + 8 * MIN,
  ...over,
});
const none = { fiveMin: [], hourly: [] };
const ages = (n: number) => Array.from({ length: n }, (_, i) => i + 0.5);
const update: MetaUpdate = { t: POSTED + 8 * MIN, from: POSTED - 4 * MIN, follower: 20, nonFollower: 80, share: 0.8 };

// Minutes 0-7 measured, 8-14 projected.
const live = Array.from({ length: 15 }, (_, i) => (i < 8 ? row(i) : row(i, { split: 'projected' })));
const livePoints = stagePoints('15m', { ...none, minute: live }, 15, ages(15));
const marksOf = (points = livePoints) =>
  splitMarks(t, { points, metaUpdates: [update], postedAt: POSTED, ageKey: 15, windowMin: 15, yMax: 12 }) as unknown as {
    markArea: { data: { xAxis: number }[][]; label: { formatter: string; fontSize: number; color: string }; itemStyle: { color: string; opacity: number } };
    markLine: { data: { coord: number[] }[][]; lineStyle: { type: string; color: string; width: number } };
    markPoint: { data: { coord: number[] }[]; symbolSize: number[] };
  };

describe('hollow symbols', () => {
  const [s] = seriesFor('Non-followers (est.)', t.nonFollower, 0.2, t, livePoints, (p) => p.nonFollower);
  it('projected points are hollow: surface fill, 1.8px series-coloured stroke', () => {
    const projected = s.data.filter((d) => d.value[0]! > 8);
    expect(projected.length).toBe(7);
    for (const d of projected) expect(d.itemStyle).toEqual({ color: t.surface, borderColor: t.nonFollower, borderWidth: 1.8 });
  });
  it('measured points keep the filled dot', () => {
    for (const d of s.data.filter((d) => d.value[0]! < 8)) expect(d.itemStyle).toBeUndefined();
  });
  it('mixed points are hollow too', () => {
    const pts = stagePoints('1h', { ...none, minute: live }, 15, ages(15));
    const [h] = seriesFor('x', t.nonFollower, 0.2, t, pts, (p) => p.nonFollower);
    expect(h.data[0].itemStyle).toBeUndefined();
    expect(h.data[1].itemStyle?.borderWidth).toBe(1.8); // minutes 5-9: 3 measured, 2 projected
  });
});

describe('projected band, edge and ticks', () => {
  it('band runs from the last update to the newest minute, ink 6% with an 11px ink-3 label', () => {
    const m = marksOf();
    expect(m.markArea.data[0][0].xAxis).toBe(8);
    expect(m.markArea.data[0][1].xAxis).toBe(15);
    expect(m.markArea.itemStyle).toEqual({ color: t.ink, opacity: 0.06 });
    expect(m.markArea.label).toMatchObject({ formatter: 'Projected', fontSize: 11, color: t.ink3 });
  });
  it('the left edge is a full-height dashed ink-3 segment at the update minute', () => {
    const e = marksOf().markLine;
    expect(e.data[0][0].coord).toEqual([8, 0]);
    expect(e.data[0][1].coord).toEqual([8, 12]);
    expect(e.lineStyle).toMatchObject({ type: 'dashed', color: t.ink3, width: 1 });
  });
  it('a tick sits at each update inside the window', () => {
    const m = splitMarks(t, {
      points: livePoints,
      metaUpdates: [update, { ...update, t: POSTED + 30 * MIN }],
      postedAt: POSTED,
      ageKey: 15,
      windowMin: 15,
      yMax: 12,
    }) as unknown as ReturnType<typeof marksOf>;
    expect(m.markPoint.data.map((d) => d.coord)).toEqual([[8, 0]]);
    expect(m.markPoint.symbolSize).toEqual([2, 7]);
  });
  it('no band or edge when nothing is projected', () => {
    const measured = stagePoints('15m', { ...none, minute: Array.from({ length: 15 }, (_, i) => row(i)) }, 15, ages(15));
    const m = marksOf(measured);
    expect(m.markArea).toBeUndefined();
    expect(m.markLine).toBeUndefined();
    expect(m.markPoint.data).toHaveLength(1);
  });
  it('splitYMax leaves headroom above the tallest line', () => {
    expect(splitYMax(livePoints)).toBeCloseTo(8 * 1.15);
  });
});

describe('all-views line for steps without a split', () => {
  const minute = [
    ...Array.from({ length: 5 }, (_, i) => row(i)),
    ...Array.from({ length: 5 }, (_, i) => row(5 + i, { split: 'unavailable', splitUpdateAt: null, estFollower: null, estNonFollower: null })),
  ];
  const pts = stagePoints('15m', { ...none, minute }, 10, ages(10));
  it('is drawn in ink-3, 2px solid, no area, with the exact views, only where there is no split', () => {
    const [s] = allViewsSeries(t, pts);
    expect(s.name).toBe('All views');
    expect(s.lineStyle).toMatchObject({ color: t.ink3, width: 2, type: 'solid' });
    expect(s.areaStyle.opacity).toBe(0);
    expect(s.symbol).toBe('circle');
    expect(s.symbolSize).toBe(5);
    expect(s.data.map((d) => d.value[1])).toEqual([null, null, null, null, null, 10, 10, 10, 10, 10]);
    expect(s.data.every((d) => d.itemStyle === undefined)).toBe(true);
  });
  it('split lines keep their gaps there', () => {
    const [f] = seriesFor('f', t.follower, 0.28, t, pts, (p) => p.follower);
    expect(f.data.map((d) => d.value[1])).toEqual([2, 2, 2, 2, 2, null, null, null, null, null]);
  });
  it('absent when every step has a split', () => {
    expect(allViewsSeries(t, livePoints)).toEqual([]);
  });
  it('a mixed step that includes no-split minutes keeps its split values and has no all-views point', () => {
    const m5 = [row(0), row(1), row(2), row(3, { split: 'none', splitUpdateAt: null, estFollower: null, estNonFollower: null }), row(4, { split: 'none', splitUpdateAt: null, estFollower: null, estNonFollower: null })];
    const p = stagePoints('1h', { ...none, minute: m5 }, 5, ages(5));
    expect(p[0].split).toBe('mixed');
    expect(p[0].nonFollower).toBe(24);
    expect(allViewsSeries(t, p)).toEqual([]);
  });
});

describe('ECharts registration', () => {
  it('registers the components the post chart marks need (an unregistered markLine draws nothing)', () => {
    const src = readFileSync('src/web/charts/echarts.ts', 'utf8');
    for (const c of ['MarkAreaComponent', 'MarkLineComponent', 'MarkPointComponent']) expect(src).toMatch(new RegExp(`echarts\\.use\\(\\[[^\\]]*\\b${c}\\b`));
  });
});

describe('chartAriaLabel', () => {
  it('claims a split and counts measured and projected minutes', () => {
    expect(chartAriaLabel('15m', true, livePoints)).toBe(
      'Views over the first 15 minutes, split into estimated followers and non-followers. 150 views in the steps shown. 8 minutes measured, 7 projected.',
    );
  });
  it('does not claim a split when the stage has none', () => {
    const minute = Array.from({ length: 5 }, (_, i) => row(i, { split: 'none', splitUpdateAt: null, estFollower: null, estNonFollower: null }));
    const p = stagePoints('15m', { ...none, minute }, 5, ages(5));
    expect(chartAriaLabel('15m', true, p)).toBe('Views over the first 15 minutes. 50 views in the steps shown.');
  });
  it('all-views stages are unchanged', () => {
    const p = stagePoints('12h', { ...none, minute: Array.from({ length: 60 }, (_, i) => row(i)) }, 120, ages(120));
    expect(chartAriaLabel('12h', false, p)).toMatch(/^Views over the first 12 hours\. \d+ views in the steps shown\.$/);
  });
});
