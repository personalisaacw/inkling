import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Mark } from '../../src/web/components/brand/Mark';

const m = { exports: {} as { svg: (dir: string, o: object) => string } };
runInNewContext(readFileSync('docs/brand/mark/mark.js', 'utf8'), { module: m, globalThis: {} });
const dValues = (s: string) => [...s.matchAll(/ d="([^"]+)"/g)].map((x) => x[1]);

describe('Mark', () => {
  for (const [size, tier] of [[64, 'full'], [32, 'small'], [16, 'fav']] as const) {
    it(`matches mark.js geometry at ${size}px (${tier})`, () => {
      const expected = dValues(m.exports.svg('now', { size, tier }));
      const html = renderToStaticMarkup(createElement(Mark, { size }));
      expect(dValues(html)).toEqual(expected);
      expect(html).toContain('currentColor');
      expect(html).toContain('fill="var(--mark-drop)"');
      expect(html).not.toContain('var(--signal)');
      expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    });
  }
  it('is decorative unless titled', () => {
    expect(renderToStaticMarkup(createElement(Mark, { size: 24 }))).toContain('aria-hidden="true"');
    const t = renderToStaticMarkup(createElement(Mark, { size: 24, title: 'Inkling' }));
    expect(t).not.toContain('aria-hidden');
    expect(t).toContain('<title>Inkling</title>');
  });
});
