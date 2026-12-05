/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LiveRing } from '../../src/web/components/LiveRing';

const css = readFileSync('src/web/styles.css', 'utf8');

describe('LiveRing', () => {
  it('is a decorative span', () => {
    const html = renderToStaticMarkup(createElement(LiveRing, { className: 'x' }));
    expect(html).toContain('live-ring');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/^<span/);
  });
  it('is styled, with a reduced-motion block, and replaces live-dot', () => {
    expect(css).toContain('.live-ring');
    const rm = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)', css.indexOf('.live-ring')));
    expect(rm.slice(0, 300)).toContain('.live-ring');
    expect(css).not.toContain('live-dot');
  });
  it('shares one tab bar height variable', () => {
    expect(css).toContain('--tabbar-h');
    expect(css).toContain('calc(var(--tabbar-h) + 1px + env(safe-area-inset-bottom))');
    expect(css).not.toContain('3.5rem + env');
    expect(readFileSync('src/web/routes/root.tsx', 'utf8')).not.toContain('min-h-14');
  });
});
