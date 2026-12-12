import { beforeEach, describe, expect, it } from 'vitest';
import { offsetFor, resetScrollMemory, save } from '../../src/web/swipe/scrollMemory';

describe('scroll memory', () => {
  beforeEach(() => resetScrollMemory());

  it('returns the saved offset when the page is still tall enough', () => {
    save(1, 400);
    expect(offsetFor(1, 2000, 844)).toBe(400);
  });

  it('clamps to the bottom of the page: save 900, height 1200, viewport 844 gives 356', () => {
    save(1, 900);
    expect(offsetFor(1, 1200, 844)).toBe(356);
  });

  it('keeps an offset that fits', () => {
    save(2, 200);
    expect(offsetFor(2, 1200, 844)).toBe(200);
  });

  it('is 0 when the page is shorter than the viewport', () => {
    save(0, 300);
    expect(offsetFor(0, 500, 844)).toBe(0);
  });

  it('is 0 for a tab never saved and for an unknown tab', () => {
    expect(offsetFor(1, 1200, 844)).toBe(0);
    expect(offsetFor(7 as 0, 1200, 844)).toBe(0);
    save(7 as 0, 500);
    expect(offsetFor(7 as 0, 5000, 844)).toBe(0);
  });

  it('keeps each tab separately and ignores negatives and NaN', () => {
    save(0, 100);
    save(1, 200);
    save(2, -50);
    save(2, Number.NaN);
    expect(offsetFor(0, 3000, 800)).toBe(100);
    expect(offsetFor(1, 3000, 800)).toBe(200);
    expect(offsetFor(2, 3000, 800)).toBe(0);
  });
});
