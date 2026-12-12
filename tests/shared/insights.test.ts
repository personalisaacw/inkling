import { describe, expect, it } from "vitest";
import { slicesFromRunningTotals, splitByShare, ESTIMATE_WINDOW_MIN, type Slice } from "../../src/shared/insights";
import { pacificMidnight } from "../../src/shared/schedule";

const H = 3_600_000;
const day1 = pacificMidnight(Date.UTC(2026, 5, 10, 18));
const day2 = pacificMidnight(day1 + 30 * H);

describe("slicesFromRunningTotals", () => {
  it("turns running totals within one day into slices, the first starting at midnight", () => {
    const rows = [
      { capturedAt: day1 + 10 * H, windowSince: day1, value: 10 },
      { capturedAt: day1 + 11 * H, windowSince: day1, value: 25 },
    ];
    expect(slicesFromRunningTotals(rows, day1, day1 + 24 * H)).toEqual([
      { from: day1, to: day1 + 10 * H, account: 10 },
      { from: day1 + 10 * H, to: day1 + 11 * H, account: 15 },
    ]);
  });

  it("restarts from 0 in a new window, and the closing-day row closes the previous day", () => {
    const rows = [
      { capturedAt: day1 + 22 * H, windowSince: day1, value: 50 },
      // first poll after midnight: closing row for day 1 and the first row of day 2 share a capture time
      { capturedAt: day2 + 5 * 60_000, windowSince: day1, value: 60 },
      { capturedAt: day2 + 5 * 60_000, windowSince: day2, value: 2 },
      { capturedAt: day2 + H, windowSince: day2, value: 9 },
    ];
    const s = slicesFromRunningTotals(rows, day1 + 20 * H, day2 + 2 * H);
    const sums = (a: number, b: number) => s.filter((x) => x.from >= a && x.to <= b).reduce((t, x) => t + (x.account ?? 0), 0);
    // day 1 slice 22h -> closing is 10 and ends at midnight, not at the closing capture time
    expect(s.find((x) => x.from === day1 + 22 * H)).toEqual({ from: day1 + 22 * H, to: day2, account: 10 });
    expect(s.find((x) => x.from === day2)).toEqual({ from: day2, to: day2 + 5 * 60_000, account: 2 });
    expect(s.find((x) => x.from === day2 + 5 * 60_000)).toEqual({ from: day2 + 5 * 60_000, to: day2 + H, account: 7 });
    expect(sums(day2, day2 + 2 * H)).toBe(9);
  });

  it("skips null rows and merges across them", () => {
    const rows = [
      { capturedAt: day1 + 10 * H, windowSince: day1, value: 10 },
      { capturedAt: day1 + 11 * H, windowSince: day1, value: null },
      { capturedAt: day1 + 12 * H, windowSince: day1, value: 25 },
    ];
    const s = slicesFromRunningTotals(rows, day1 + 10 * H, day1 + 12 * H);
    expect(s).toEqual([{ from: day1 + 10 * H, to: day1 + 12 * H, account: 15 }]);
  });

  it("clips slices to the asked range, scaling the change by the overlap", () => {
    const rows = [{ capturedAt: day1 + 10 * H, windowSince: day1, value: 100 }];
    expect(slicesFromRunningTotals(rows, day1 + 5 * H, day1 + 20 * H)).toEqual([
      { from: day1 + 5 * H, to: day1 + 10 * H, account: 50 },
    ]);
  });
});

describe("splitByShare", () => {
  const slice = (account: number | null): Slice => ({ from: 0, to: H, account });

  it("gives the post its share of the account change", () => {
    const r = splitByShare([slice(100)], () => 30, () => 120);
    expect(r).toEqual({ value: 25, partial: false });
  });

  it("two posts sharing a slice sum to at most the account change", () => {
    const a = splitByShare([slice(100)], () => 70, () => 100).value;
    const b = splitByShare([slice(100)], () => 90, () => 100).value;
    expect(a + b).toBeLessThanOrEqual(200);
    expect(splitByShare([slice(100)], () => 300, () => 100).value).toBe(100);
  });

  it("a slice with account views 0 or null contributes 0 and marks partial", () => {
    expect(splitByShare([slice(100)], () => 5, () => 0)).toEqual({ value: 0, partial: true });
    expect(splitByShare([slice(100)], () => 5, () => null)).toEqual({ value: 0, partial: true });
    expect(splitByShare([slice(100)], () => null, () => 10)).toEqual({ value: 0, partial: true });
    expect(splitByShare([slice(null)], () => 5, () => 10)).toEqual({ value: 0, partial: true });
  });

  it("counts a negative follower change, clamping the final value at 0", () => {
    expect(splitByShare([slice(10), slice(-3)], () => 1, () => 1).value).toBe(7);
    expect(splitByShare([slice(-3)], () => 1, () => 1).value).toBe(0);
  });

  it("exports the 2-day window", () => {
    expect(ESTIMATE_WINDOW_MIN).toBe(2880);
  });
});
