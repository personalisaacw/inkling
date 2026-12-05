import { afterEach, describe, expect, it, vi } from 'vitest';
import { DrawGate } from '../../src/web/charts/drawGate';
import { prefersReducedMotion } from '../../src/web/motion';

afterEach(() => vi.unstubAllGlobals());

describe('prefersReducedMotion', () => {
  it('is false without a window (SSR, unit tests)', () => {
    expect(prefersReducedMotion()).toBe(false);
  });
  it('follows the media query', () => {
    vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }) });
    expect(prefersReducedMotion()).toBe(true);
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('DrawGate: the chart draws in on the first render and after a reset, never on polling', () => {
  it('draws once, then not on later updates (polling)', () => {
    const g = new DrawGate();
    expect(g.take(false)).toBe(true);
    expect(g.take(false)).toBe(false);
    expect(g.take(false)).toBe(false);
  });
  it('draws again after reset (a new chart: stage change, remount, StrictMode re-init)', () => {
    const g = new DrawGate();
    g.take(false);
    g.reset();
    expect(g.take(false)).toBe(true);
    expect(g.take(false)).toBe(false);
  });
  it('never draws under reduced motion, and the first update is not saved up for later', () => {
    const g = new DrawGate();
    expect(g.take(true)).toBe(false);
    expect(g.take(false)).toBe(false);
  });
});
