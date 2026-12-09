import { describe, expect, it } from 'vitest';
import { clampToCaptureEnd } from '../../src/shared/captureEnd';

const at = (...a: number[]) => a.map((ageMin) => ({ ageMin, views: ageMin }));

describe('clampToCaptureEnd', () => {
  it('leaves a series that has not reached 48 h alone', () => {
    const s = at(2819, 2879);
    expect(clampToCaptureEnd(s)).toBe(s);
  });
  it('2879 stays, 2880 stays, 2881 becomes 2880', () => {
    expect(clampToCaptureEnd(at(2879)).map((p) => p.ageMin)).toEqual([2879]);
    expect(clampToCaptureEnd(at(2820, 2880)).map((p) => p.ageMin)).toEqual([2820, 2880]);
    expect(clampToCaptureEnd(at(2820, 2881)).map((p) => p.ageMin)).toEqual([2820, 2880]);
  });
  it('drops everything after the first capture at or after 48 h and does not mutate the input', () => {
    const s = at(2820, 2880.4, 2940.4, 3600);
    expect(clampToCaptureEnd(s).map((p) => p.ageMin)).toEqual([2820, 2880]);
    expect(s[1].ageMin).toBe(2880.4);
  });
});
