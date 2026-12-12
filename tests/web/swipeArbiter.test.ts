import { describe, expect, it } from 'vitest';
import { decideLock, startOwner } from '../../src/web/swipe/arbiter';

const base = { width: 390, mode: 'tabs', standalone: true, fullBack: true } as const;

describe('startOwner', () => {
  it('never claims the pill', () => {
    for (const x of [5, 200, 385]) {
      expect(startOwner({ ...base, x, start: 'pill' })).toEqual({ kind: 'none' });
    }
  });
  it('standalone tabs: edges win over a control', () => {
    expect(startOwner({ ...base, x: 10, start: 'control' })).toEqual({ kind: 'pager', edge: 'left' });
    expect(startOwner({ ...base, x: 380, start: 'control' })).toEqual({ kind: 'pager', edge: 'right' });
    expect(startOwner({ ...base, x: 200, start: 'control' })).toEqual({ kind: 'none' });
    expect(startOwner({ ...base, x: 200, start: 'content' })).toEqual({ kind: 'pager', edge: null });
  });
  it('plain Safari tab: edges unclaimed, content rule applies', () => {
    expect(startOwner({ ...base, standalone: false, x: 10, start: 'content' })).toEqual({ kind: 'pager', edge: null });
    expect(startOwner({ ...base, standalone: false, x: 10, start: 'control' })).toEqual({ kind: 'none' });
  });
  it('post mode', () => {
    const p = { ...base, mode: 'post' } as const;
    expect(startOwner({ ...p, x: 10, start: 'control' })).toEqual({ kind: 'back', edge: true });
    expect(startOwner({ ...p, x: 200, start: 'content' })).toEqual({ kind: 'back', edge: false });
    expect(startOwner({ ...p, x: 200, start: 'content', fullBack: false })).toEqual({ kind: 'none' });
    expect(startOwner({ ...p, x: 200, start: 'control' })).toEqual({ kind: 'none' });
    expect(startOwner({ ...p, standalone: false, x: 10, start: 'content' })).toEqual({ kind: 'back', edge: false });
  });
});

describe('decideLock', () => {
  const content = { kind: 'pager', edge: null } as const;
  it('is pending inside the slop', () => {
    expect(decideLock({ dx: 5, dy: 3, owner: content, mode: 'tabs' })).toBe('pending');
  });
  it('uses the lock ratio', () => {
    expect(decideLock({ dx: 14, dy: 7, owner: content, mode: 'tabs' })).toBe('horizontal');
    expect(decideLock({ dx: 14, dy: 8, owner: content, mode: 'tabs' })).toBe('vertical');
  });
  it('edge owners lock horizontal in the allowed direction', () => {
    const back = { kind: 'back', edge: true } as const;
    expect(decideLock({ dx: 15, dy: 12, owner: back, mode: 'post' })).toBe('horizontal');
    expect(decideLock({ dx: -15, dy: 0, owner: back, mode: 'post' })).toBe('vertical');
  });
  it('pager edges lock only in their allowed direction within 45 degrees', () => {
    const l = { kind: 'pager', edge: 'left' } as const;
    const r = { kind: 'pager', edge: 'right' } as const;
    expect(decideLock({ dx: 15, dy: 0, owner: l, mode: 'tabs' })).toBe('horizontal');
    expect(decideLock({ dx: -15, dy: 0, owner: l, mode: 'tabs' })).toBe('vertical');
    expect(decideLock({ dx: 10, dy: 14, owner: l, mode: 'tabs' })).toBe('vertical');
    expect(decideLock({ dx: 12, dy: 10, owner: l, mode: 'tabs' })).toBe('horizontal');
    expect(decideLock({ dx: -15, dy: 3, owner: r, mode: 'tabs' })).toBe('horizontal');
    expect(decideLock({ dx: 15, dy: 0, owner: r, mode: 'tabs' })).toBe('vertical');
  });
  it('post content: leftward is never back', () => {
    const o = { kind: 'back', edge: false } as const;
    expect(decideLock({ dx: -20, dy: 0, owner: o, mode: 'post' })).toBe('vertical');
    expect(decideLock({ dx: 20, dy: 0, owner: o, mode: 'post' })).toBe('horizontal');
  });
  it('owner none is never horizontal', () => {
    expect(decideLock({ dx: 40, dy: 0, owner: { kind: 'none' }, mode: 'tabs' })).toBe('vertical');
  });
});
