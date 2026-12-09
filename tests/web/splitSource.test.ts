import { describe, expect, it } from 'vitest';
import { clockTime } from '../../src/web/charts/splitSource';

const T0 = Date.UTC(2026, 11, 7, 5, 28);

describe('clockTime', () => {
  it('formats h:mm AM/PM in en-US', () => {
    expect(clockTime(T0)).toBe(new Date(T0).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
    expect(clockTime(T0)).toMatch(/^\d{1,2}:\d{2}\s[AP]M$/);
  });
});
