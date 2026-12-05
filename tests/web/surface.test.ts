import { describe, expect, it } from 'vitest';
import { SURFACES, SURFACE_KEY, readSurface, writeSurface } from '../../src/web/surface/surface';

describe('surface store', () => {
  it('lists the three styles and the storage key', () => {
    expect(SURFACES).toEqual(['depth', 'glass', 'spotlight']);
    expect(SURFACE_KEY).toBe('gd-surface');
  });
  it('defaults to depth with no store', () => {
    expect(readSurface(null)).toBe('depth');
  });
  it('reads a valid value', () => {
    expect(readSurface({ getItem: () => 'glass' })).toBe('glass');
    expect(readSurface({ getItem: () => 'spotlight' })).toBe('spotlight');
  });
  it('falls back to depth on an invalid or missing value', () => {
    expect(readSurface({ getItem: () => 'neon' })).toBe('depth');
    expect(readSurface({ getItem: () => null })).toBe('depth');
  });
  it('falls back to depth when the store throws', () => {
    expect(
      readSurface({
        getItem: () => {
          throw new Error();
        },
      }),
    ).toBe('depth');
  });
  it('never throws on write', () => {
    expect(() =>
      writeSurface(
        {
          setItem: () => {
            throw new Error();
          },
        },
        'glass',
      ),
    ).not.toThrow();
    expect(() => writeSurface(null, 'glass')).not.toThrow();
  });
  it('writes under the key', () => {
    const calls: string[][] = [];
    writeSurface({ setItem: (k, v) => void calls.push([k, v]) }, 'spotlight');
    expect(calls).toEqual([['gd-surface', 'spotlight']]);
  });
});
