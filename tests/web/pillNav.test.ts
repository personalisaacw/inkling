/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NAV_TABS, activeTabIndex, nextShrunk } from '../../src/web/nav/pillNav';

describe('NAV_TABS', () => {
  it('lists Home then Posts', () => expect(NAV_TABS.map((t) => t.label)).toEqual(['Home', 'Posts']));
});

describe('activeTabIndex', () => {
  it('home', () => expect(activeTabIndex('/')).toBe(0));
  it('posts', () => expect(activeTabIndex('/posts')).toBe(1));
  it('under posts', () => expect(activeTabIndex('/posts/abc')).toBe(1));
  it('not a prefix match', () => expect(activeTabIndex('/postsx')).toBe(-1));
  it('unknown', () => expect(activeTabIndex('/nope')).toBe(-1));
});

describe('nextShrunk', () => {
  it('shrinks on scroll down past threshold', () => expect(nextShrunk(false, 200, 10)).toBe(true));
  it('not before the threshold', () => expect(nextShrunk(false, 60, 10)).toBe(false));
  it('expands on scroll up', () => expect(nextShrunk(true, 300, -10)).toBe(false));
  it('expands near the top', () => expect(nextShrunk(true, 30, 2)).toBe(false));
  it('keeps shrunk on jitter', () => expect(nextShrunk(true, 300, 3)).toBe(true));
  it('keeps expanded on jitter', () => expect(nextShrunk(false, 300, -3)).toBe(false));
});

describe('pill.css', () => {
  const css = readFileSync('src/web/nav/pill.css', 'utf8');
  it('is glass: 7px blur, saturate, webkit prefix, 45% fill', () => {
    expect(css).toContain('blur(7px) saturate(180%)');
    expect(css).toContain('-webkit-backdrop-filter');
    expect(css).toContain('var(--color-surface) 45%');
  });
  it('is a capsule', () => expect(css).toContain('border-radius: 999px'));
  it('goes solid under reduced transparency or more contrast', () => {
    const i = css.indexOf('@media (prefers-reduced-transparency: reduce), (prefers-contrast: more)');
    expect(i).toBeGreaterThan(-1);
    expect(css.slice(i, i + 400)).toContain('backdrop-filter: none');
  });
  it('has a shrunk state that a 640px block resets', () => {
    expect(css).toContain('.pill-nav[data-shrunk]');
    const i = css.indexOf('@media (min-width: 640px)');
    expect(i).toBeGreaterThan(-1);
    expect(css.slice(i, css.indexOf('@media (prefers-color-scheme', i))).toContain('.pill-nav[data-shrunk]');
  });
  it('has a reduced-motion block', () => expect(css).toContain('prefers-reduced-motion: reduce'));
  it('has a scroll-edge fade: 6px blur, mask, no animation', () => {
    const i = css.indexOf('.scroll-edge {');
    expect(i).toBeGreaterThan(-1);
    const block = css.slice(i, css.indexOf('}', i));
    expect(block).toContain('blur(6px)');
    expect(block).toContain('mask-image');
    expect(block).toContain('pointer-events: none');
    expect(block).not.toContain('transition');
  });
  it('drops the scroll-edge blur in the solid fallback', () => {
    const i = css.indexOf('@media (prefers-reduced-transparency: reduce), (prefers-contrast: more)');
    const block = css.slice(i, css.indexOf('@media (prefers-contrast: more)', i));
    expect(block).toContain('.scroll-edge');
    expect(block.slice(block.indexOf('.scroll-edge'))).toContain('backdrop-filter: none');
  });
});
