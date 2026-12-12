import { describe, expect, it } from 'vitest';
import { isShellPath, isTabPath, modeOf, tabOf } from '../../src/web/swipe/paths';

describe('shell paths', () => {
  it('renders the tabs and a post in the shell, nothing else', () => {
    for (const p of ['/', '/posts', '/growth', '/posts/abc']) expect(isShellPath(p)).toBe(true);
    for (const p of ['/goal', '/nope', '/posts/', '/posts/a/b', '/growth/x']) expect(isShellPath(p)).toBe(false);
  });
  it('knows the mode and the tab a path belongs to', () => {
    expect(modeOf('/posts')).toBe('tabs');
    expect(modeOf('/posts/abc')).toBe('post');
    expect([tabOf('/'), tabOf('/posts'), tabOf('/growth'), tabOf('/posts/abc')]).toEqual([0, 1, 2, 1]);
  });
  it('tells tab paths from the rest', () => {
    expect(isTabPath('/growth')).toBe(true);
    expect(isTabPath('/posts/abc')).toBe(false);
    expect(isTabPath(undefined)).toBe(false);
  });
});
