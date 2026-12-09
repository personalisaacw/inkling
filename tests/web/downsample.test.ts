import { describe, expect, it } from 'vitest';
import { downsample } from '../../src/web/charts/downsample';

const make = (n: number) => Array.from({ length: n }, (_, i) => ({ t: i * 60, v: i * i }));

describe('downsample', () => {
  it('reduces 300 points to 30 real points keeping first and last', () => {
    const pts = make(300);
    const out = downsample(pts, 30);
    expect(out).toHaveLength(30);
    expect(out[0]).toBe(pts[0]);
    expect(out[29]).toBe(pts[299]);
    for (const p of out) expect(pts).toContain(p);
    for (let i = 1; i < out.length; i++) expect(out[i].t).toBeGreaterThan(out[i - 1].t);
  });
  it('returns short input unchanged', () => {
    const pts = make(10);
    expect(downsample(pts, 30)).toEqual(pts);
  });
});
