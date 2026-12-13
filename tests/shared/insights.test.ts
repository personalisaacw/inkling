import { describe, expect, it } from "vitest";
import { buildInsight, slicesFromRunningTotals, splitByShare, ESTIMATE_WINDOW_MIN, type InsightInput, type Slice } from "../../src/shared/insights";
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
    const a = splitByShare([slice(100)], () => 30, () => 100).value;
    const b = splitByShare([slice(100)], () => 60, () => 100).value;
    expect(a).toBe(30);
    expect(b).toBe(60);
    expect(a + b).toBeLessThanOrEqual(100);
    expect(splitByShare([slice(100)], () => 300, () => 100).value).toBe(100);
  });

  it("a slice with account views null contributes 0 and marks partial", () => {
    expect(splitByShare([slice(100)], () => 5, () => null, 10 * H)).toEqual({ value: 0, partial: true });
    expect(splitByShare([slice(100)], () => null, () => 10)).toEqual({ value: 0, partial: true });
    expect(splitByShare([slice(null)], () => 5, () => 10)).toEqual({ value: 0, partial: true });
  });

  it("counts a negative follower change, clamping the final value at 0", () => {
    expect(splitByShare([slice(10), slice(-3)], () => 1, () => 1).value).toBe(7);
    expect(splitByShare([slice(-3)], () => 1, () => 1).value).toBe(0);
  });

  describe("account totals that land in batches", () => {
    const MIN = 60_000;
    const sl = (a: number, b: number, account: number | null): Slice => ({ from: a * MIN, to: b * MIN, account });
    const post = (a: number, b: number) => (b - a) / MIN;
    const acct = (a: number, b: number) => (2 * (b - a)) / MIN;
    const WTO = 70 * MIN;

    // The account gained nothing over the first 10 min, so that slice is carried into the next one.
    const quietFirst = (a: number, b: number) => (b <= 10 * MIN ? 0 : acct(a, b));

    it("a zero-gain slice carries into the next one: its change is split with the next slice's share", () => {
      // carried 3 + 4 = 7 over [0, 70]: post 70 / account 140 = 0.5 -> 3.5. Without the carry it would be 2.
      const r = splitByShare([sl(0, 10, 3), sl(10, 70, 4)], post, quietFirst, WTO);
      expect(r).toEqual({ value: 3.5, partial: false });
    });

    it("a trailing zero-account slice never marks partial, even long before the end", () => {
      const quietLast = (a: number, b: number) => (a >= 60 * MIN ? 0 : acct(a, b));
      expect(splitByShare([sl(0, 60, 4), sl(60, 100, 0)], post, quietLast, 200 * MIN)).toEqual({ value: 2, partial: false });
    });

    it("a zero-gain carry older than 70 min before the end that never resolves marks partial", () => {
      const never = () => 0;
      expect(splitByShare([sl(0, 10, 3), sl(10, 20, 2)], post, never, 100 * MIN)).toEqual({ value: 0, partial: true });
    });

    it("a carried change not yet resolved is forgiven within 70 min of the end, partial when older", () => {
      expect(splitByShare([sl(0, 10, 3)], post, () => 0, 60 * MIN).partial).toBe(false);
      expect(splitByShare([sl(0, 10, 3)], post, () => 0, 100 * MIN).partial).toBe(true);
    });

    it("a slice whose account reading has not landed yet is forgiven within 70 min of the end, partial when older", () => {
      const lagging = (a: number, b: number) => (b <= 67 * MIN ? acct(a, b) : null);
      const slices = [sl(0, 60, 4), sl(60, 120, 6)];
      expect(splitByShare(slices, post, lagging, 130 * MIN)).toEqual({ value: 2, partial: false });
      expect(splitByShare(slices, post, lagging, 200 * MIN)).toEqual({ value: 2, partial: true });
    });

    it("forgiving a null tail slice still flushes an older carry by the usual rule", () => {
      const lagging = (a: number, b: number) => (b <= 120 * MIN ? 0 : null);
      const r = splitByShare([sl(60, 120, 3), sl(120, 180, 5)], post, lagging, 183 * MIN);
      expect(r.partial).toBe(true);
    });

    it("a null account gain on a recent slice is forgiven even when the post side is null too", () => {
      expect(splitByShare([sl(0, 60, 4), sl(60, 120, 6)], (a, b) => (b > 60 * MIN ? null : post(a, b)), (a, b) => (b <= 60 * MIN ? acct(a, b) : null), 130 * MIN))
        .toEqual({ value: 2, partial: false });
    });

    it("a real null still marks partial and drops the carry", () => {
      expect(splitByShare([sl(0, 10, 0), sl(10, 70, null)], post, acct, WTO).partial).toBe(true);
      expect(splitByShare([sl(0, 70, 5)], () => null, acct, WTO).partial).toBe(true);
    });

    it("a gap between slices flushes the carry with the same rule", () => {
      const quietThenBusy = (a: number, b: number) => (b <= 10 * MIN ? 0 : acct(a, b));
      const r = splitByShare([sl(0, 10, 3), sl(200, 260, 4)], post, quietThenBusy, 260 * MIN);
      expect(r.partial).toBe(true);
      expect(r.value).toBe(2);
    });
  });

  it("exports the 2-day window", () => {
    expect(ESTIMATE_WINDOW_MIN).toBe(2880);
  });
});

describe("buildInsight coverage and soFar", () => {
  const MIN = 60_000;
  type Row = { capturedAt: number; windowSince: number; value: number | null };
  const make = (postedAt: number, ageMin: number, profileRows: Row[], viewTimes: Row[] = profileRows): InsightInput => ({
    postedAt, now: postedAt + ageMin * MIN, isReel: true, lengthMs: null,
    snaps: [0, ageMin / 2, ageMin].map((a) => ({
      t: postedAt + a * MIN, views: a * 10, reach: 1, shares: null, reposts: null, totalInteractions: null, skipRate: null, avgWatchMs: null, profileVisits: null, follows: null,
    })),
    profileRows,
    viewRows: viewTimes.map((r) => ({ capturedAt: r.capturedAt, windowSince: r.windowSince, follower: (r.value ?? 0) * 5, nonFollower: (r.value ?? 0) * 5 })),
    followerHours: [], nonFollowerShare: null, earlier: [],
  });
  const row = (capturedAt: number, windowSince: number, value: number | null = 100): Row => ({ capturedAt, windowSince, value });

  // The post straddles midnight; the previous day's last row is missing its closing figure, leaving an interior gap.
  const gap = (gapMin: number) => {
    const posted = day2 - 50 * MIN;
    const rows = [row(day2 - gapMin * MIN, day1), row(posted + 100 * MIN, day2)];
    return buildInsight(make(posted, 100, rows)).profileVisits;
  };
  it("is partial when an interior gap leaves under 90% covered, and not at 91%", () => {
    expect(gap(11)?.partial).toBe(true);
    expect(gap(9)?.partial).toBe(false);
  });

  const posted = day1 + H;
  it("forgives a short not-yet-captured tail: 3 h old, hourly captures, last one 30 min ago", () => {
    const rows = [row(posted + H, day1, 100), row(posted + 2 * H, day1, 200), row(posted + 150 * MIN, day1, 250)];
    expect(buildInsight(make(posted, 180, rows)).profileVisits?.partial).toBe(false);
  });

  it("a long silence at the end still counts as a gap", () => {
    const rows = [row(posted + 10 * MIN, day1), row(posted + 2 * H, day1, null), row(posted + 150 * MIN, day1, null)];
    expect(buildInsight(make(posted, 180, rows, [row(posted + 150 * MIN, day1)])).profileVisits?.partial).toBe(true);
  });

  it("a window with no profile slice at all is partial, not a confident 0", () => {
    // the only row was captured before the post existed, so no slice reaches the post's window
    const p = buildInsight(make(day1 + 2 * H, 100, [row(day1 + H / 2, day1, 5)], [row(day1 + 2 * H + 100 * MIN, day1)])).profileVisits;
    expect(p).toEqual({ value: 0, partial: true, soFar: true });
  });

  it("soFar is false once the post is older than 2880 minutes", () => {
    const rows = [row(posted + 3000 * MIN, day1)];
    expect(buildInsight(make(posted, 3000, rows)).profileVisits?.soFar).toBe(false);
    expect(buildInsight(make(posted, 2879, [row(posted + 2879 * MIN, day1)])).profileVisits?.soFar).toBe(true);
  });
});

describe("buildInsight own counts and Reels-only usual", () => {
  const snap = (t: number, o: Partial<InsightInput["snaps"][number]> = {}) => ({
    t, views: 10, reach: 5, shares: null, reposts: null, totalInteractions: null, skipRate: null, avgWatchMs: null, profileVisits: null, follows: null, ...o,
  });
  const input = (o: Partial<InsightInput>): InsightInput => ({
    postedAt: 0, now: 3_600_000, isReel: false, lengthMs: null, snaps: [snap(1000)], profileRows: [], viewRows: [], followerHours: [],
    nonFollowerShare: null, earlier: [], ...o,
  });
  it("carries the latest non-null profile visits and follows of the post", () => {
    const r = buildInsight(input({ snaps: [snap(1000, { profileVisits: 3, follows: 1 }), snap(2000, { profileVisits: 71, follows: 4 }), snap(3000)] }));
    expect(r.profileVisitsCount).toBe(71);
    expect(r.followsCount).toBe(4);
    const none = buildInsight(input({}));
    expect(none.profileVisitsCount).toBeNull();
    expect(none.followsCount).toBeNull();
  });
  it("new followers: an hour where all views did not grow (batch lag) gets a share of 0, not a missing one", () => {
    const posted = day1 + H;
    const vr = (k: number, follower: number, nonFollower: number) => ({ capturedAt: posted + k * H, windowSince: day1, follower, nonFollower });
    const r = buildInsight(input({
      postedAt: posted, now: posted + 3 * H, isReel: true,
      snaps: [0, 90, 180].map((m) => snap(posted + m * 60_000, { views: m * 10 })),
      viewRows: [vr(0, 0, 0), vr(1, 10, 5), vr(2, 0, 6), vr(3, 0, 6)],
      followerHours: [0, 1, 2, 3].map((k, n) => ({ hour: posted + k * H, followers: [100, 102, 105, 105][n] })),
    }));
    expect(r.newFollowers).toEqual({ value: 2, partial: false, soFar: true });
  });
  describe("new followers without a follower-type share (fallback path), account readings at :07", () => {
    const posted = day1 + H;
    const vr = (k: number) => ({ capturedAt: posted + k * H + 7 * 60_000, windowSince: day1, follower: 40 * (k + 1), nonFollower: 60 * (k + 1) });
    const run = (hours: number, readings: number) => buildInsight(input({
      postedAt: posted, now: posted + hours * H, isReel: true, nonFollowerShare: null,
      snaps: [0, hours * 30, hours * 60].map((m) => snap(posted + m * 60_000, { views: m * 10 })),
      viewRows: Array.from({ length: readings }, (_, k) => vr(k)),
      followerHours: Array.from({ length: hours + 1 }, (_, k) => ({ hour: posted + k * H, followers: 100 + 3 * k })),
    })).newFollowers;
    it("the last follower slice ends after the latest reading: not partial", () => {
      expect(run(3, 3)?.partial).toBe(false);
    });
    it("an older slice with no reading stays partial", () => {
      expect(run(5, 3)?.partial).toBe(true);
    });
  });
  it("Views per account compares with earlier Reels only", () => {
    const e = (isReel: boolean, views: number) => ({ isReel, views, reach: 10, shares: null, totalInteractions: null, skipRate: null, avgWatchMs: null });
    const earlier = [e(false, 20), e(false, 20), e(false, 20), e(true, 30), e(true, 30)];
    expect(buildInsight(input({ isReel: true, earlier })).usual.viewsPerAccount).toBeNull();
    expect(buildInsight(input({ isReel: true, earlier: [...earlier, e(true, 30)] })).usual.viewsPerAccount).toBe(3);
    expect(buildInsight(input({ isReel: false, earlier })).usual.viewsPerAccount).toBeNull();
  });
});

describe("buildInsight watch values from the one-time fetch", () => {
  const snap = (t: number, o: Partial<InsightInput["snaps"][number]> = {}) => ({
    t, views: 10, reach: 5, shares: null, reposts: null, totalInteractions: null, skipRate: null, avgWatchMs: null, profileVisits: null, follows: null, ...o,
  });
  const input = (o: Partial<InsightInput>): InsightInput => ({
    postedAt: 0, now: 3_600_000, isReel: true, lengthMs: null, snaps: [snap(1000)], profileRows: [], viewRows: [], followerHours: [],
    nonFollowerShare: null, earlier: [], ...o,
  });
  const got = { skipRate: 0.4, avgWatchMs: 5000, at: 1_700_000_000_000, attempts: 1 };
  it("uses the fetched values when no snapshot has them", () => {
    const r = buildInsight(input({ ended: true, backfill: got }));
    expect(r).toMatchObject({ skipRate: 0.4, avgWatchMs: 5000, watchSource: "backfill", backfillAt: got.at });
  });
  it("a snapshot value wins over the fetched one", () => {
    const r = buildInsight(input({ ended: true, snaps: [snap(1000, { skipRate: 0.1, avgWatchMs: 9000 })], backfill: got }));
    expect(r).toMatchObject({ skipRate: 0.1, avgWatchMs: 9000, watchSource: "tracked", backfillAt: null });
  });
  it("says tracked while the post is still tracking, even with no value", () => {
    expect(buildInsight(input({ ended: false, backfill: null })).watchSource).toBe("tracked");
  });
  it("finished with no value and a fetch still to come says notCollected; after 3 empty tries, notShared", () => {
    expect(buildInsight(input({ ended: true, backfill: { skipRate: null, avgWatchMs: null, at: null, attempts: 0 } })).watchSource).toBe("notCollected");
    expect(buildInsight(input({ ended: true, backfill: { skipRate: null, avgWatchMs: null, at: null, attempts: 2 } })).watchSource).toBe("notCollected");
    expect(buildInsight(input({ ended: true, backfill: { skipRate: null, avgWatchMs: null, at: null, attempts: 3 } })).watchSource).toBe("notShared");
  });
  it("is null for a post that is not a Reel", () => {
    expect(buildInsight(input({ isReel: false, ended: true, backfill: null })).watchSource).toBeNull();
  });
  it("earlier finished Reels with only fetched values count toward the usual", () => {
    const e = (skipRate: number | null, avgWatchMs: number | null) => ({ isReel: true, views: null, reach: null, shares: null, totalInteractions: null, skipRate, avgWatchMs });
    const r = buildInsight(input({ earlier: [e(0.2, 1000), e(0.4, 2000), e(0.6, 3000)] }));
    expect(r.usual.hook).toBeCloseTo(0.6, 5);
    expect(r.usual.watch).toBe(2000);
  });
});

describe("buildInsight watch share", () => {
  const snap = { t: 1000, views: 10, reach: 5, shares: null, reposts: null, totalInteractions: null, skipRate: null, avgWatchMs: null, profileVisits: null, follows: null };
  const input = (o: Partial<InsightInput>): InsightInput => ({
    postedAt: 0, now: 3_600_000, isReel: true, lengthMs: 10_000, snaps: [snap], profileRows: [], viewRows: [], followerHours: [],
    nonFollowerShare: null, earlier: [], ...o,
  });
  const e = (avgWatchMs: number | null, lengthMs: number | null, isReel = true) => ({ isReel, views: null, reach: null, shares: null, totalInteractions: null, skipRate: null, avgWatchMs, lengthMs });
  it("one earlier reel with a length is enough", () => {
    expect(buildInsight(input({ earlier: [e(4000, 10_000)] })).usual.watchShare).toBeCloseTo(0.4, 5);
  });
  it("is null with no earlier reel that has both, and for a non-Reel", () => {
    expect(buildInsight(input({ earlier: [e(4000, null), e(null, 8000), e(4000, 8000, false)] })).usual.watchShare).toBeNull();
    expect(buildInsight(input({ isReel: false, earlier: [e(4000, 10_000)] })).usual.watchShare).toBeNull();
    expect(buildInsight(input({})).usual.watchShare).toBeNull();
  });
  it("is the median over those with both", () => {
    const r = buildInsight(input({ earlier: [e(2000, 10_000), e(9000, 10_000), e(5000, 10_000), e(1, null)] }));
    expect(r.usual.watchShare).toBeCloseTo(0.5, 5);
  });
  it("still needs 3 for the seconds usual", () => {
    expect(buildInsight(input({ earlier: [e(2000, 10_000)] })).usual.watch).toBeNull();
  });
  it("reports the length source passed in", () => {
    expect(buildInsight(input({ lengthSource: "manual" })).lengthSource).toBe("manual");
    expect(buildInsight(input({ lengthMs: null })).lengthSource).toBeNull();
  });
});
