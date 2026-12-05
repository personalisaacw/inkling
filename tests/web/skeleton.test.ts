/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HomeSkeleton, PostSkeleton, PostsSkeleton, Skeleton } from '../../src/web/components/Skeleton';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.tsx?$/.test(p) ? [p] : [];
  });
}

describe('Skeleton', () => {
  it('is an aria-hidden shimmer block that takes a className', () => {
    const html = renderToStaticMarkup(createElement(Skeleton, { className: 'h-4 w-10' }));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/class="skeleton[^"]*h-4 w-10/);
  });
  for (const [name, C] of Object.entries({ HomeSkeleton, PostsSkeleton, PostSkeleton })) {
    it(`${name} is a status with an sr-only Loading and no ellipsis`, () => {
      const html = renderToStaticMarkup(createElement(C));
      expect(html).toContain('role="status"');
      expect(html).toContain('<span class="sr-only">Loading</span>');
      expect(html).not.toMatch(/Loading(…|\.\.\.)/);
      expect(html).not.toContain('<ul');
    });
  }
  it('no file in src/web says Loading… or Loading...', () => {
    for (const f of walk('src/web')) expect(readFileSync(f, 'utf8'), f).not.toMatch(/Loading(…|\.\.\.)/);
  });
  it('styles.css has a reduced-motion rule for .skeleton', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^}]*\.skeleton[^}]*\{/);
  });
});
