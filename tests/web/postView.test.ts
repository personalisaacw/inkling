import { describe, expect, it } from 'vitest';
import type { PreviousPost } from '../../src/shared/api-types';
import type { MediaPoint } from '../../src/shared/types';
import { bandNumberSize, bandSize, deltaView, metricViews, readRange, readViewMode, savePref } from '../../src/web/postView';

const point = (over: Partial<MediaPoint> = {}): MediaPoint => ({
  t: 0, views: 100, reach: 80, likes: 10, comments: 2, shares: 1, saved: 3,
  totalInteractions: 16, follows: 1, profileVisits: 4, ...over,
});

const prev = (views: number, i: number): PreviousPost => ({
  id: `p${i}`,
  postedAt: 1000 - i,
  values: { views, reach: null, likes: null, comments: null, shares: null, saved: null, follows: null, profileVisits: null },
});
// newest first, views 7..1
const previous = [7, 6, 5, 4, 3, 2, 1].map(prev);

describe('metricViews', () => {
  it('omits metrics whose latest value is null', () => {
    const latest = point({ follows: null, profileVisits: null });
    expect(metricViews(latest, [latest], [], 5).map((m) => m.key)).toEqual([
      'views', 'reach', 'likes', 'comments', 'shares', 'saved',
    ]);
  });

  it('uses the newest 5 or 15 earlier posts, bars oldest first', () => {
    const latest = point();
    const v5 = metricViews(latest, [latest], previous, 5).find((m) => m.key === 'views')!;
    expect(v5.bars).toEqual([3, 4, 5, 6, 7]);
    expect(v5.cmp?.n).toBe(5);
    const v15 = metricViews(latest, [latest], previous, 15).find((m) => m.key === 'views')!;
    expect(v15.bars).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(v15.cmp?.n).toBe(7);
  });

  it('has no comparison and no bars without earlier posts', () => {
    const latest = point();
    for (const m of metricViews(latest, [latest], [], 5)) {
      expect(m.cmp).toBeNull();
      expect(m.bars).toEqual([]);
    }
  });

  it('line holds this post non-null values oldest first', () => {
    const pts = [point({ t: 1, views: 10 }), point({ t: 2, views: null }), point({ t: 3, views: 30 })];
    const views = metricViews(pts[2], pts, [], 5).find((m) => m.key === 'views')!;
    expect(views.line).toEqual([10, 30]);
  });
});

describe('deltaView', () => {
  it('up, down and flat', () => {
    const up = deltaView(38);
    expect([up.text, up.dir, up.sr(5)]).toEqual(['38%', 'up', 'above your last 5 posts']);
    const down = deltaView(-22);
    expect([down.text, down.dir, down.sr(5)]).toEqual(['22%', 'down', 'below your last 5 posts']);
    const flat = deltaView(0);
    expect([flat.text, flat.dir, flat.sr(5)]).toEqual(['0%', 'flat', 'same as your last 5 posts']);
  });
});

describe('stored preferences', () => {
  const store = (v: string | null) => ({ getItem: () => v });
  const throwing = {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('denied'); },
  };

  it('readViewMode', () => {
    expect(readViewMode(null)).toBe('simple');
    expect(readViewMode(store('analytical'))).toBe('analytical');
    expect(readViewMode(store('junk'))).toBe('simple');
    expect(readViewMode(store(null))).toBe('simple');
    expect(readViewMode(throwing)).toBe('simple');
  });

  it('readRange', () => {
    expect(readRange(null)).toBe(5);
    expect(readRange(store('15'))).toBe(15);
    expect(readRange(store('7'))).toBe(5);
    expect(readRange(throwing)).toBe(5);
  });

  it('savePref writes and swallows errors', () => {
    const seen: [string, string][] = [];
    savePref({ setItem: (k, v) => void seen.push([k, v]) }, 'gd.post.range', '15');
    expect(seen).toEqual([['gd.post.range', '15']]);
    expect(() => savePref(throwing, 'gd.post.view', 'simple')).not.toThrow();
    expect(() => savePref(null, 'gd.post.view', 'simple')).not.toThrow();
  });
});

describe('bandNumberSize', () => {
  it('keeps the large size for short numbers and steps down as the formatted number grows', () => {
    expect(bandNumberSize('7')).toBe('lg');
    expect(bandNumberSize('1,284')).toBe('lg');
    expect(bandNumberSize('10,034')).toBe('md');
    expect(bandNumberSize('100,034')).toBe('sm');
    expect(bandNumberSize('1,234,567')).toBe('sm');
  });
});

describe('bandSize', () => {
  it('uses the smallest step any number needs, so the band stays aligned', () => {
    expect(bandSize(['8,027', '620'])).toBe('lg');
    expect(bandSize(['10,034', '8,027', '620'])).toBe('md');
    expect(bandSize(['1,234,567', '31'])).toBe('sm');
    expect(bandSize([])).toBe('lg');
  });
});
