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
