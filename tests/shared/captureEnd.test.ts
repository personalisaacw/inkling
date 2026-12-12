import { describe, expect, it } from 'vitest';
import { clampToCaptureEnd } from '../../src/shared/captureEnd';

const at = (...a: number[]) => a.map((ageMin) => ({ ageMin, views: ageMin }));

describe('clampToCaptureEnd', () => {
  it('leaves a series that has not reached 96 h alone', () => {
    const s = at(2820, 2880);
    expect(clampToCaptureEnd(s)).toBe(s);
  });
  it('5759 stays, 5760 stays, 5761 becomes 5760', () => {
    expect(clampToCaptureEnd(at(5759)).map((p) => p.ageMin)).toEqual([5759]);
    expect(clampToCaptureEnd(at(5700, 5760)).map((p) => p.ageMin)).toEqual([5700, 5760]);
    expect(clampToCaptureEnd(at(5700, 5761)).map((p) => p.ageMin)).toEqual([5700, 5760]);
  });
  it('drops everything after the first capture at or after 96 h and does not mutate the input', () => {
    const s = at(5700, 5760.4, 5820.4, 6000);
    expect(clampToCaptureEnd(s).map((p) => p.ageMin)).toEqual([5700, 5760]);
    expect(s[1].ageMin).toBe(5760.4);
  });
});
