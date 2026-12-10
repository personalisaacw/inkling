import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Mark } from '../../src/web/components/brand/Mark';

const m = {
  exports: {} as {
    svg: (o: object) => string;
    paths: (tier: string) => { line: string; drop: string; lineWidth: number };
  },
};
runInNewContext(readFileSync('docs/brand/mark/inkling.js', 'utf8'), { module: m, globalThis: {} });
const dValues = (s: string) => [...s.matchAll(/ d="([^"]+)"/g)].map((x) => x[1]);

/** Densely sampled outline of an absolute M/C/A/Z path (A is a semicircle, sweep 1). Stroke excluded. */
function sample(d: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let cur: [number, number] = [0, 0];
  for (const seg of d.match(/[A-Za-z][^A-Za-z]*/g) ?? []) {
    const n = (seg.slice(1).match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (seg[0] === 'M') { cur = [n[0], n[1]]; out.push(cur); }
    else if (seg[0] === 'C') {
      for (let i = 0; i < n.length; i += 6) {
        const [p0, p1, p2, p3] = [cur, [n[i], n[i + 1]], [n[i + 2], n[i + 3]], [n[i + 4], n[i + 5]]];
        for (let k = 0; k <= 400; k++) {
          const t = k / 400, u = 1 - t;
          out.push([0, 1].map((j) => u ** 3 * p0[j] + 3 * u * u * t * p1[j] + 3 * u * t * t * p2[j] + t ** 3 * p3[j]) as [number, number]);
        }
        cur = p3 as [number, number];
      }
    } else if (seg[0] === 'A') {
      const end: [number, number] = [n[5], n[6]], r = n[0];
      const c = [(cur[0] + end[0]) / 2, (cur[1] + end[1]) / 2];
      const a0 = Math.atan2(cur[1] - c[1], cur[0] - c[0]);
      for (let k = 0; k <= 400; k++) out.push([c[0] + r * Math.cos(a0 + (Math.PI * k) / 400), c[1] + r * Math.sin(a0 + (Math.PI * k) / 400)]);
      cur = end;
    }
  }
  return out;
}

describe('Mark', () => {
  for (const [size, tier] of [[64, 'full'], [32, 'small'], [16, 'fav']] as const) {
    it(`matches inkling.js geometry at ${size}px (${tier})`, () => {
      const expected = dValues(m.exports.svg({ size, tier }));
      const html = renderToStaticMarkup(createElement(Mark, { size }));
      expect(dValues(html)).toEqual(expected);
      expect(dValues(html).length).toBe(2);
      expect(html).toContain('currentColor');
      expect(html).toContain('fill="var(--mark-drop)"');
      expect(html).toContain('stroke-linecap="round"');
      expect(html).not.toContain('stroke-dasharray');
      expect(html).not.toContain('var(--signal)');
      expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    });
  }
  it('line width scales by tier', () => {
    expect(m.exports.paths('full').lineWidth).toBeCloseTo(4.6, 2);
    expect(m.exports.paths('small').lineWidth).toBeCloseTo(5.52, 2);
    expect(m.exports.paths('fav').lineWidth).toBeCloseTo(6.67, 2);
  });
  for (const tier of ['full', 'small', 'fav']) {
    it(`geometric bounding box (stroke excluded) is centred at (32, 31), matching round 7 (${tier})`, () => {
      const p = m.exports.paths(tier);
      const pts = [...sample(p.line), ...sample(p.drop)];
      const xs = pts.map(([x]) => x), ys = pts.map(([, y]) => y);
      expect(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - 32)).toBeLessThan(0.25);
      expect(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - 31)).toBeLessThan(0.25);
    });
  }
  it('is decorative unless titled', () => {
    expect(renderToStaticMarkup(createElement(Mark, { size: 24 }))).toContain('aria-hidden="true"');
    const t = renderToStaticMarkup(createElement(Mark, { size: 24, title: 'Inkling' }));
    expect(t).not.toContain('aria-hidden');
    expect(t).toContain('<title>Inkling</title>');
  });
});
