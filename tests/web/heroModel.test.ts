import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AccountOverview, PostDetail, PostSummary } from '../../src/shared/api-types';
import { clockTime } from '../../src/web/charts/splitSource';
import { AudienceTile } from '../../src/web/home/SupportTiles';
import type { MinuteRow } from '../../src/shared/types';
import { readFileSync } from 'node:fs';
import { FirstHourChart, chartGeometry, chartTop } from '../../src/web/home/FirstHourChart';
import { type FirstHourSeries, heroModel } from '../../src/web/home/heroModel';

const MIN = 60_000;
const NOW = 10_000_000_000;
const flat = (v: number) => Array.from({ length: 61 }, () => v);

function post(ageMin: number, views: number | null = 100): PostSummary {
  return {
    id: 'p',
    caption: null,
    permalink: null,
    thumbnailUrl: null,
    mediaProductType: null,
    postedAt: NOW - ageMin * MIN,
    status: 'ok',
    latest: views === null ? null : ({ views, t: NOW } as PostSummary['latest']),
    captureCount: 1,
    gapCount: 0,
  };
}

function rows(n: number, split: boolean): MinuteRow[] {
  return Array.from({ length: n }, (_, minute) => ({
    minute,
    dViews: 10,
    dReach: 0,
    dInteractions: 0,
    dSharesSaves: 0,
    estFollower: split ? 4 : null,
    estNonFollower: split ? 6 : null,
    quality: 'ok' as MinuteRow['quality'],
    split: (split ? 'measured' : 'unavailable') as MinuteRow['split'],
    splitUpdateAt: null,
  }));
}

function detail(
  p: PostSummary,
  opts: { prev?: number[]; split?: boolean; n?: number; curve?: number[] | null } = {},
): PostDetail {
  return {
    post: p,
    minute: rows(opts.n ?? 90, opts.split ?? true),
    points: Array.from({ length: opts.n ?? 90 }, (_, m) => ({ t: p.postedAt + m * MIN, views: (m + 1) * 10 })),
    previous: (opts.prev ?? []).map((views, i) => ({
      id: `q${i}`,
      postedAt: 0,
      values: { views } as PostDetail['previous'][number]['values'],
    })),
    usual: opts.curve ? { ages: opts.curve.map((_, i) => i), views: opts.curve } : null,
  } as unknown as PostDetail;
}

describe('heroModel', () => {
  it('waiting when there is no latest point', () => {
    const p = post(5, null);
    const m = heroModel(p, detail(p), NOW);
    expect(m.waiting).toBe(true);
    expect(m.chip).toBeNull();
    expect(m.chart).toBeNull();
  });

  it('has no chip and no usual without a usual curve', () => {
    const p = post(20);
    const m = heroModel(p, detail(p), NOW);
    expect(m.ratio).toBeNull();
    expect(m.chip).toBeNull();
    expect(m.chart?.usual).toBeNull();
  });

  it('chip for ratio 2.3 goes up', () => {
    const p = post(20, 230);
    const m = heroModel(p, detail(p, { curve: flat(100) }), NOW);
    expect(m.chip).toEqual({ text: '↑ 2.3× your usual', tone: 'up' });
  });

  it('chip for ratio 0.8 goes down', () => {
    const p = post(20, 80);
    const m = heroModel(p, detail(p, { curve: flat(100) }), NOW);
    expect(m.chip).toEqual({ text: '0.8× your usual', tone: 'down' });
  });

  it('ratio exactly 1.0 is tone up', () => {
    const p = post(20, 100);
    const m = heroModel(p, detail(p, { curve: flat(100) }), NOW);
    expect(m.chip?.tone).toBe('up');
  });

  it('live at age 20', () => {
    const p = post(20);
    const m = heroModel(p, detail(p), NOW);
    expect(m.live).toBe(true);
    expect(m.heading).toBe('Live · 20 min');
    expect(m.chart?.upto).toBe(20);
    expect(m.chart?.now).toBe(20);
    expect(m.chart?.total).toHaveLength(21);
    expect(m.chart?.follower).toHaveLength(21);
    expect(m.chart?.total[20]).toBe(21 * 10);
    expect(m.chart?.follower[20]).toBeCloseTo(21 * 4, 6);
  });

  it('not live at age 300', () => {
    const p = post(300);
    const m = heroModel(p, detail(p), NOW);
    expect(m.live).toBe(false);
    expect(m.heading).toBe('Latest post');
    expect(m.chart?.upto).toBe(60);
    expect(m.chart?.now).toBeNull();
    expect(m.chart?.total).toHaveLength(61);
  });

  it('falls back to total views without a follower split', () => {
    const p = post(20);
    const m = heroModel(p, detail(p, { split: false }), NOW);
    expect(m.chart?.split).toBe(false);
    expect(m.chart?.follower).toEqual([]);
    expect(m.chart?.total[20]).toBe(210);
  });

  it('chart is null without detail', () => {
    const m = heroModel(post(20), undefined, NOW);
    expect(m.chart).toBeNull();
    expect(m.waiting).toBe(false);
  });
});

describe('FirstHourChart', () => {
  it('renders an accessible svg with tokens and no hex', () => {
    const p = post(20);
    const m = heroModel(p, detail(p, { curve: Array.from({ length: 61 }, (_, i) => i * 12) }), NOW);
    const html = renderToStaticMarkup(
      createElement(FirstHourChart, { series: m.chart!, label: 'Views in the first hour: test' }),
    );
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Views in the first hour: test. 20 minutes measured, 0 projected"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-live="off"');
    expect(html).not.toContain('role="tooltip"'); // only while a minute is shown
    expect(html).toContain('var(--signal)');
    expect(html).toContain('var(--series-follower)');
    expect(html).toContain('stroke-dasharray');
    expect(html).toContain('class="draw"');
    // No dasharray on the data lines: a stretched svg measures dashes in screen space and stops short of minute 60.
    expect(html).not.toMatch(/class="draw"[^>]*stroke-dasharray/);
    expect(html).not.toContain('pathLength');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('has a key naming every series, marked estimated, and names them in the accessible label', () => {
    const p = post(20);
    const m = heroModel(p, detail(p, { curve: Array.from({ length: 61 }, (_, i) => i * 12) }), NOW);
    const html = renderToStaticMarkup(createElement(FirstHourChart, { series: m.chart!, label: 'x' }));
    expect(html).toContain('Non-followers (est.)');
    expect(html).toContain('Followers (est.)');
    expect(html).toContain('Your usual');
  });

  it('shows the fallback caption when not split', () => {
    const p = post(20);
    const m = heroModel(p, detail(p, { split: false }), NOW);
    const html = renderToStaticMarkup(createElement(FirstHourChart, { series: m.chart!, label: 'x' }));
    expect(html).toContain('All views · Meta hasn&#x27;t sent follower counts since');
    expect(html).not.toContain('follower split not available yet');
  });
});

describe('heroModel totals', () => {
  it('ignores rows with no split when scaling the follower band', () => {
    const p = post(20);
    const d = detail(p, { n: 3 });
    d.minute[1] = { ...d.minute[1], estFollower: null, estNonFollower: null, dViews: 7 };
    const m = heroModel(p, d, NOW);
    expect(m.chart?.split).toBe(true);
    expect(m.chart?.total.slice(0, 3)).toEqual([10, 20, 30]);
    m.chart?.follower.slice(0, 3).forEach((f, i) => expect(f).toBeCloseTo(m.chart!.total[i] * 0.4, 6));
  });

  it('sorts rows, carries views forward over missing minutes and starts at 0 before the first point', () => {
    const p = post(10);
    const d = detail(p, { n: 0 });
    d.minute = [
      { ...rows(1, true)[0], minute: 5 },
      { ...rows(1, true)[0], minute: 2 },
    ];
    d.points = [{ t: p.postedAt + 2 * MIN, views: 50 }] as PostDetail['points'];
    const m = heroModel(p, d, NOW);
    expect(m.chart?.total).toEqual([0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 50]);
    expect(m.chart?.follower[1]).toBe(0);
    expect(m.chart?.follower[5]).toBeCloseTo(20, 6);
  });

  it('keeps the follower band at or below the total even when estimates disagree with views', () => {
    const p = post(20, 441);
    const d = detail(p, { n: 21 });
    d.minute = d.minute.map((r) => ({ ...r, estFollower: 1, estNonFollower: 2 }));
    d.points = [{ t: p.postedAt + 15 * MIN, views: 441 }] as PostDetail['points'];
    const c = heroModel(p, d, NOW).chart!;
    expect(c.total[20]).toBe(441);
    c.follower.forEach((f, i) => expect(f).toBeLessThanOrEqual(c.total[i] + 1e-9));
  });

  it('chart total at upto equals the latest views and agrees in direction with the chip', () => {
    const p = post(20, 441);
    const d = detail(p, { n: 21, curve: Array.from({ length: 61 }, (_, i) => i * 11) });
    d.points = [
      { t: p.postedAt + 1 * MIN, views: 97 },
      { t: p.postedAt + 20 * MIN, views: 441 },
    ] as PostDetail['points'];
    const m = heroModel(p, d, NOW);
    const c = m.chart!;
    expect(c.total[c.upto]).toBe(441);
    expect(m.chip?.tone).toBe('up');
    expect(c.total[c.upto]).toBeGreaterThan(c.usual![c.upto]);
  });
});

function ser(over: Partial<FirstHourSeries>): FirstHourSeries {
  return {
    upto: 20,
    split: true,
    follower: [],
    total: [],
    usual: null,
    now: 20,
    rows: [],
    updates: [],
    projectedFrom: null,
    splitState: 'split',
    postedAt: 0,
    lastUpdateAt: null,
    splitAt: null,
    ...over,
  };
}

describe('heroModel split source', () => {
  const upd = (m: number, p: PostSummary) => ({
    t: p.postedAt + m * MIN,
    from: p.postedAt + (m - 8) * MIN,
    follower: 20,
    nonFollower: 80,
    share: 0.8,
  });

  it('exposes only the minutes drawn: 0..upto-1', () => {
    const p = post(20);
    const c = heroModel(p, detail(p), NOW).chart!;
    expect(c.rows.map((r) => r.minute)).toEqual(Array.from({ length: 20 }, (_, i) => i));
    expect(heroModel(post(300), detail(post(300)), NOW).chart!.rows).toHaveLength(60);
  });

  it('projectedFrom is the minute of the newest update when projected minutes exist', () => {
    const p = post(30);
    const d = detail(p, { n: 60 });
    const u = upd(12, p);
    d.metaUpdates = [upd(5, p), u];
    d.minute = d.minute.map((r) =>
      r.minute >= 12 ? { ...r, split: 'projected', splitUpdateAt: u.t } : { ...r, split: 'measured', splitUpdateAt: u.t },
    );
    const c = heroModel(p, d, NOW).chart!;
    expect(c.projectedFrom).toBe(12);
    expect(c.updates).toEqual(d.metaUpdates);
    expect(c.splitState).toBe('split');
    expect(c.split).toBe(true);
  });

  it('projectedFrom rounds a mid-minute update up, and splitAt is the newest ratio update', () => {
    const p = post(30);
    const d = detail(p, { n: 60 });
    const t = p.postedAt + 12.5 * MIN;
    d.metaUpdates = [{ t, from: p.postedAt, follower: 20, nonFollower: 80, share: 0.8 }];
    d.minute = d.minute.map((r) => ({ ...r, split: r.minute >= 13 ? 'projected' : 'measured', splitUpdateAt: t }));
    const c = heroModel(p, d, NOW).chart!;
    expect(c.projectedFrom).toBe(13);
    expect(c.splitAt).toBe(t);
  });

  it('projectedFrom is null when nothing is projected', () => {
    const p = post(30);
    expect(heroModel(p, detail(p), NOW).chart!.projectedFrom).toBeNull();
  });

  const blank =
    (split: 'none' | 'unavailable') =>
    (r: MinuteRow): MinuteRow => ({ ...r, estFollower: null, estNonFollower: null, split, splitUpdateAt: null });

  it('all none: all views, state none', () => {
    const p = post(20);
    const d = detail(p);
    d.minute = d.minute.map(blank('none'));
    const c = heroModel(p, d, NOW).chart!;
    expect(c.split).toBe(false);
    expect(c.splitState).toBe('none');
  });

  it('all unavailable: all views, state unavailable', () => {
    const p = post(20);
    const d = detail(p);
    d.minute = d.minute.map(blank('unavailable'));
    const c = heroModel(p, d, NOW).chart!;
    expect(c.split).toBe(false);
    expect(c.splitState).toBe('unavailable');
  });

  it('follower boundary carries the share across a none minute', () => {
    const p = post(10);
    const d = detail(p, { n: 10 });
    d.minute[4] = blank('none')(d.minute[4]);
    const c = heroModel(p, d, NOW).chart!;
    expect(c.follower[4]).toBeGreaterThan(0);
    expect(c.follower[4] / c.total[4]).toBeCloseTo(0.4, 6);
    expect(c.follower[5] / c.total[5]).toBeCloseTo(0.4, 6);
  });
});

describe('FirstHourChart split source UI', () => {
  const html = (over: Partial<FirstHourSeries>) =>
    renderToStaticMarkup(createElement(FirstHourChart, { series: ser(over), label: 'x', now: NOW }));
  it('footnote copy per state', () => {
    expect(html({ split: false, splitState: 'none' })).toContain('All views · waiting for Meta&#x27;s first follower update');
    expect(html({ split: false, splitState: 'unavailable', lastUpdateAt: NOW })).toMatch(
      /All views · Meta hasn&#x27;t sent follower counts since \d{1,2}:\d{2}\s?[AP]M/,
    );
  });
  it('split footnote prints the ratio update the band starts at, not the newest update of any kind', () => {
    const h = html({
      projectedFrom: 10,
      postedAt: NOW - 20 * MIN,
      splitAt: NOW - 10 * MIN,
      lastUpdateAt: NOW - 3 * 3_600_000,
    });
    expect(h).toContain(`up to ${clockTime(NOW - 10 * MIN)};`);
    expect(h).not.toContain(`up to ${clockTime(NOW - 3 * 3_600_000)};`);
  });
  it('pointer scrubbing is silent: the live region is off until the keyboard drives it', () => {
    expect(html({})).toContain('aria-live="off"');
    expect(html({})).not.toContain('aria-live="polite"');
  });
  it('legend shows Projected and Meta update when they occur', () => {
    const h = html({
      projectedFrom: 10,
      postedAt: NOW - 20 * MIN,
      updates: [{ t: NOW - 10 * MIN, from: NOW - 18 * MIN, follower: 1, nonFollower: 1, share: 0.5 }],
    });
    expect(h).toContain('Projected');
    expect(h).toContain('Meta update');
    expect(html({})).not.toContain('Meta update');
  });
});

describe('AudienceTile', () => {
  const tile = (recentViews: AccountOverview['recentViews']) =>
    renderToStaticMarkup(
      createElement(AudienceTile, {
        data: { username: null, followers: [], latestFollowers: null, mediaCount: null, recentViews },
        now: NOW,
      }),
    );
  it("says it is waiting for today's first update when there is no snapshot yet", () => {
    expect(tile(null)).toContain('Waiting for today&#x27;s first follower update');
    expect(tile(null)).not.toContain('No follower split yet');
  });
  it('footnote reads Today (Pacific day) · as of <time>', () => {
    const h = tile({ follower: 10, nonFollower: 30, windowSince: NOW - 3_600_000, asOf: NOW });
    expect(h).toContain(`Today (Pacific day) · as of ${clockTime(NOW)}`);
  });
});

describe('chartGeometry', () => {
  const total = Array.from({ length: 21 }, (_, i) => i * 10);
  const follower = Array.from({ length: 21 }, (_, i) => i * 4);

  it('keeps the follower edge at or below the total edge', () => {
    const g = chartGeometry(ser({ total, follower }), 600, 200);
    g.followerPts.forEach(([, fy], i) => expect(fy).toBeGreaterThanOrEqual(g.totalPts[i][1]));
  });

  it('closes the non-follower area along the follower edge', () => {
    const g = chartGeometry(ser({ total, follower }), 600, 200);
    const back = g.followerPts
      .slice()
      .reverse()
      .map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(' L');
    expect(g.upperArea.endsWith(`L${back} Z`)).toBe(true);
    expect(g.upperArea.startsWith(g.totalLine)).toBe(true);
  });

  it('puts the now line at x(now) and the marker on the total edge', () => {
    const g = chartGeometry(ser({ total, follower }), 600, 200);
    expect(g.nowX).toBe(g.x(20));
    expect(g.nowY).toBe(g.totalPts[20][1]);
    expect(chartGeometry(ser({ total, follower, now: null })).nowX).toBeNull();
  });

  it('has no NaN at age 0 or with an all-zero series', () => {
    const z = [0, 0, 0, 0, 0, 0];
    const cases = [
      ser({ upto: 0, now: 0, total: [0], follower: [0] }),
      ser({ upto: 5, now: 5, total: z, follower: z, usual: [0, 0, 0] }),
      ser({ upto: 5, now: 5, split: false, total: z, follower: [] }),
    ];
    for (const s of cases) {
      const g = chartGeometry(s, 600, 200);
      expect(JSON.stringify(g)).not.toContain('NaN');
      expect(g.upperArea).not.toContain('NaN');
      const html = renderToStaticMarkup(createElement(FirstHourChart, { series: s, label: 'x' }));
      expect(html).not.toContain('NaN');
    }
  });

  it('renders the now marker without foreignObject', () => {
    const html = renderToStaticMarkup(createElement(FirstHourChart, { series: ser({ total, follower }), label: 'x' }));
    expect(html).not.toContain('foreignObject');
    expect(html).toContain('now-ring');
  });

  it('stops the now ring under reduced motion', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toContain('.now-ring');
    const rm = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(rm).toMatch(/\.now-ring \{ animation: none; opacity: 0; \}/);
  });
});

describe('chartTop', () => {
  const usual = Array.from({ length: 61 }, (_, i) => i * 12);
  const total = Array.from({ length: 61 }, (_, i) => i * 10);
  it('live at minute 5 scales to max(views so far, usual now) x 1.2', () => {
    expect(chartTop(ser({ upto: 5, now: 5, total: total.slice(0, 6), usual }))).toBeCloseTo(60 * 1.2, 6);
    expect(chartTop(ser({ upto: 5, now: 5, total: [0, 10, 20, 30, 40, 100], usual }))).toBeCloseTo(120, 6);
  });
  it('at the end of the hour (not live) uses the full-hour max', () => {
    expect(chartTop(ser({ upto: 60, now: null, total, usual }))).toBe(720);
    expect(chartTop(ser({ upto: 60, now: null, total, usual: null }))).toBe(600);
  });
  it('is at least 1 when everything is zero', () => {
    expect(chartTop(ser({ upto: 5, now: 5, total: [0, 0, 0, 0, 0, 0], usual: [0, 0, 0, 0, 0, 0] }))).toBe(1);
    expect(chartTop(ser({ upto: 0, now: 0, total: [0], usual: null }))).toBe(1);
    expect(chartTop(ser({ upto: 60, now: null, total: [0, 0], usual: null }))).toBe(1);
  });
});

describe('hero chip rounding', () => {
  it('reads a ratio of 0.96 the same as the Posts column (1.0x, tone up)', () => {
    const p = post(20, 96);
    const m = heroModel(p, detail(p, { curve: flat(100) }), NOW);
    expect(m.chip).toEqual({ text: '↑ 1.0× your usual', tone: 'up' });
  });
});
