import { describe, expect, it } from 'vitest';
import { initialRange } from '../../src/web/growth/initialRange';

describe('initialRange', () => {
  it('uses the enabled ranges when they are already cached', () => {
    expect(initialRange('month', ['week', 'month'])).toBe('month');
    expect(initialRange(null, ['week', 'month'])).toBe('month');
    expect(initialRange('3months', ['week', 'month'])).toBe('month');
  });
  it('trusts a valid stored value when nothing is cached', () => {
    expect(initialRange('month', undefined)).toBe('month');
  });
  it('falls back to week when nothing usable is known', () => {
    expect(initialRange(null, undefined)).toBe('week');
    expect(initialRange('junk', undefined)).toBe('week');
  });
});
