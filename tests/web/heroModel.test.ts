import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AccountOverview, PostDetail, PostSummary } from '../../src/shared/api-types';
import { clockTime } from '../../src/web/charts/splitSource';
import { AudienceTile } from '../../src/web/home/SupportTiles';
import type { MinuteRow } from '../../src/shared/types';
import { heroModel } from '../../src/web/home/heroModel';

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
    expect(m.chip).toEqual({ text: '↓ 0.8× your usual', tone: 'down' });
  });

  it('rounded 0.96 reads 1.0x and goes up; 0.94 reads 0.9x and goes down', () => {
    const hi = post(20, 96);
    expect(heroModel(hi, detail(hi, { curve: flat(100) }), NOW).chip).toEqual({ text: '↑ 1.0× your usual', tone: 'up' });
    const lo = post(20, 94);
    expect(heroModel(lo, detail(lo, { curve: flat(100) }), NOW).chip).toEqual({ text: '↓ 0.9× your usual', tone: 'down' });
  });

  it('keeps the chip on a post older than 96 h, comparing its 96 h point with the usual at 96 h', () => {
    const p = post(6500, 9999); // latest is a later capture, which must be ignored
    const ages = [0, 60, 5700, 5760];
    const d = {
      post: p,
      minute: [],
      points: [0.4, 60.4, 5700.4, 5760.4, 6400.4].map((m) => ({ t: p.postedAt + m * MIN, views: m === 6400.4 ? 9999 : Math.round(m) })),
      previous: [],
      usual: { ages, views: [0, 60, 5700, 11520] },
    } as unknown as PostDetail;
    const m = heroModel(p, d, NOW);
    expect(m.ratio).toBeCloseTo(0.5, 1);
    expect(m.chip).toEqual({ text: '↓ 0.5× your usual', tone: 'down' });
  });

  it('reads a complete post that ended at 2880 against the usual at 2880', () => {
    const p = post(4000, 2880);
    p.status = 'complete';
    p.latest = { views: 2880, t: p.postedAt + 2880 * MIN } as PostSummary['latest'];
    const d = {
      post: p, minute: [], previous: [],
      points: [{ t: p.postedAt + 2880 * MIN, views: 2880 }],
      usual: { ages: [0, 2880], views: [0, 5760] },
    } as unknown as PostDetail;
    expect(heroModel(p, d, NOW).chip).toEqual({ text: '↓ 0.5× your usual', tone: 'down' });
  });

  it('keeps the chip for a finished post whose final capture is at 2880.4 when the usual stops at 2880', () => {
    const p = post(2900, 2880);
    p.status = 'complete';
    p.latest = { views: 2880, t: p.postedAt + 2880.4 * MIN } as PostSummary['latest'];
    const d = {
      post: p, minute: [], previous: [],
      points: [{ t: p.postedAt + 2880.4 * MIN, views: 2880 }],
      usual: { ages: [0, 2880], views: [0, 2880] },
    } as unknown as PostDetail;
    expect(heroModel(p, d, NOW).chip).toEqual({ text: '↑ 1.0× your usual', tone: 'up' });
  });

  it('gives a live post no end tolerance: a tracking post at 2930 against a usual ending at 2880 has no ratio', () => {
    const p = post(2930, 2880);
    p.latest = { views: 2880, t: p.postedAt + 2930 * MIN } as PostSummary['latest'];
    const d = {
      post: p, minute: [], previous: [],
      points: [{ t: p.postedAt + 2930 * MIN, views: 2880 }],
      usual: { ages: [0, 2880], views: [0, 2880] },
    } as unknown as PostDetail;
    expect(heroModel(p, d, NOW).ratio).toBeNull();
  });

  it('picks the window that holds a finished post, so a post that ended at 48 h gets the 48 h chart', () => {
    const p = post(3500, 2880);
    p.status = 'complete';
    const d = {
      post: p, minute: [], previous: [], usual: null,
      points: [{ t: p.postedAt + 0.4 * MIN, views: 1 }, { t: p.postedAt + 2880.4 * MIN, views: 2880 }],
    } as unknown as PostDetail;
    expect(heroModel(p, d, NOW).chart?.win).toBe('48h');
  });

  it('keeps the age-based window for a tracking post at 3500', () => {
    const p = post(3500, 2880);
    const d = {
      post: p, minute: [], previous: [], usual: null,
      points: [{ t: p.postedAt + 0.4 * MIN, views: 1 }, { t: p.postedAt + 2880.4 * MIN, views: 2880 }],
    } as unknown as PostDetail;
    expect(heroModel(p, d, NOW).chart?.win).toBe('96h');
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
    expect(m.chart?.nowAgeMin).toBe(20);
    expect(m.chart?.caps.length).toBeGreaterThan(1);
    expect(m.chart?.gaps).toEqual([]);
  });

  it('not live at age 300', () => {
    const p = post(300);
    const m = heroModel(p, detail(p), NOW);
    expect(m.live).toBe(false);
    expect(m.heading).toBe('Latest post');
    expect(m.chart?.nowAgeMin).toBe(300);
  });

  it('picks the window from the age: 30 min gives 1h, 3 hours gives 6h', () => {
    const young = post(30);
    expect(heroModel(young, detail(young), NOW).chart?.win).toBe('1h');
    const older = post(180);
    expect(heroModel(older, detail(older), NOW).chart?.win).toBe('6h');
  });

  it('passes the usual curve through and resamples captures to the window', () => {
    const p = post(30);
    const d = detail(p, { curve: flat(100) });
    const c = heroModel(p, d, NOW).chart!;
    expect(c.usual).toBe(d.usual);
    expect(c.caps[0].ageMin).toBe(0);
    expect(c.caps.every((x, i) => i === 0 || x.ageMin > c.caps[i - 1].ageMin)).toBe(true);
  });

  it('reports a live gap when the newest capture is old', () => {
    const p = post(40);
    const d = detail(p, { n: 20 }); // captures stop at minute 19
    const c = heroModel(p, d, NOW).chart!;
    expect(c.gaps.some((g) => g.live)).toBe(true);
  });

  it('chart is null without detail', () => {
    const m = heroModel(post(20), undefined, NOW);
    expect(m.chart).toBeNull();
    expect(m.waiting).toBe(false);
  });
});

describe('AudienceTile', () => {
  const tile = (recentViews: AccountOverview['recentViews']) =>
    renderToStaticMarkup(
      createElement(AudienceTile, {
        data: { username: null, latestFollowers: null, mediaCount: null, recentViews },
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

describe('hero chip rounding', () => {
  it('reads a ratio of 0.96 the same as the Posts column (1.0x, tone up)', () => {
    const p = post(20, 96);
    const m = heroModel(p, detail(p, { curve: flat(100) }), NOW);
    expect(m.chip).toEqual({ text: '↑ 1.0× your usual', tone: 'up' });
  });
});

describe('heroModel heading with latest option', () => {
  it('says Tracking for a non-latest post past the live window', () => {
    expect(heroModel(post(120), undefined, NOW, { latest: false }).heading).toBe('Tracking');
  });
  it('defaults to Latest post', () => {
    expect(heroModel(post(120), undefined, NOW).heading).toBe('Latest post');
  });
  it('keeps the live heading when not latest', () => {
    expect(heroModel(post(10), undefined, NOW, { latest: false }).heading).toBe('Live · 10 min');
  });
});
