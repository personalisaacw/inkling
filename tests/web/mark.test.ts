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

/** Every coordinate pair of a path; arc radii, rotation and flags are skipped. */
function coords(d: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const seg of d.match(/[A-Za-z][^A-Za-z]*/g) ?? []) {
    const n = (seg.slice(1).match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const cmd = seg[0];
    const skip = cmd === 'A' ? 5 : 0;
    const step = cmd === 'A' ? 7 : 2;
    for (let i = skip; i + 1 < n.length + (cmd === 'A' ? 0 : 0); i += step) {
      if (n[i + 1] === undefined) break;
      out.push([n[i], n[i + 1]]);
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
  it('mark is optically centred', () => {
    const p = m.exports.paths('full');
    const h = p.lineWidth / 2;
    const pts = [...coords(p.line), ...coords(p.drop)];
    expect(pts.length).toBeGreaterThan(8);
    const xs = pts.flatMap(([x]) => [x - h, x + h]);
    const ys = pts.flatMap(([, y]) => [y - h, y + h]);
    expect(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - 32)).toBeLessThan(0.75);
    expect(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - 31)).toBeLessThan(0.75);
  });
  it('is decorative unless titled', () => {
    expect(renderToStaticMarkup(createElement(Mark, { size: 24 }))).toContain('aria-hidden="true"');
    const t = renderToStaticMarkup(createElement(Mark, { size: 24, title: 'Inkling' }));
    expect(t).not.toContain('aria-hidden');
    expect(t).toContain('<title>Inkling</title>');
  });
});
