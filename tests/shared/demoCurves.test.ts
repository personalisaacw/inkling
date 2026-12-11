import { describe, expect, it } from "vitest";
import {
  demoAccountViews,
  demoBatchCutoff,
  demoComments,
  demoFollowers,
  demoMediaSplit,
  demoMediaTotals,
} from "../../src/shared/demoCurves";

const KEYS = [
  "views", "reach", "likes", "comments", "shares", "saved",
  "totalInteractions", "follows", "profileVisits",
] as const;

describe("demoCurves", () => {
  it("is monotonic non-decreasing for ages 0..3600, seeds 1..20", () => {
    for (let seed = 1; seed <= 20; seed++) {
      let prev = demoMediaTotals(seed, 0);
      for (let age = 1; age <= 3600; age++) {
        const cur = demoMediaTotals(seed, age);
        for (const k of KEYS) expect(cur[k]!).toBeGreaterThanOrEqual(prev[k]!);
        prev = cur;
      }
    }
  }, 30_000); // ~3.5s alone; exceeds the 5s default when run beside the worker project

  it("is deterministic", () => {
    expect(demoMediaTotals(7, 33)).toEqual(demoMediaTotals(7, 33));
  });

  it("breakout seed has higher non-follower share at min 45 than min 5", () => {
    const share = (age: number) => {
      const s = demoMediaSplit(3, age);
      return s.nonFollower / (s.follower + s.nonFollower);
    };
    expect(share(45)).toBeGreaterThan(share(5));
    expect(share(45)).toBeGreaterThan(0.5);
  });

  it("split sums to views", () => {
    for (const age of [0, 5, 45, 600, 3600]) {
      const s = demoMediaSplit(4, age);
      expect(s.follower + s.nonFollower).toBe(demoMediaTotals(4, age).views);
    }
  });

  it("account views include baseline and post contributions", () => {
    const t0 = 1_800_000_000_000;
    const base = demoAccountViews([], t0, t0 + 10 * 60_000);
    expect(base.follower + base.nonFollower).toBe(30);
    const withPost = demoAccountViews([{ postedAt: t0, seed: 3 }], t0, t0 + 30 * 60_000);
    expect(withPost.follower + withPost.nonFollower).toBeGreaterThan(90);
  });

  it("followers increase over time", () => {
    expect(demoFollowers(1_800_000_000_000 + 86_400_000 * 5, [])).toBeGreaterThan(demoFollowers(1_800_000_000_000, []));
  });

  it("followers never decrease except on dip days, and a dip day ends lower than it started", () => {
    const H = 3_600_000;
    const D = 24 * H;
    const epoch = Date.UTC(2026, 0, 1);
    const isDip = (t: number) => {
      const d = (t - epoch) / D;
      return d >= 17 && d % 17 < 1 + 1e-9 && Math.floor(d / 17) >= 1;
    };
    let prev = demoFollowers(epoch + 10 * D, []);
    for (let t = epoch + 10 * D + H; t <= epoch + 60 * D; t += H) {
      const v = demoFollowers(t, []);
      if (!isDip(t)) expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    for (const k of [1, 2, 3]) {
      const start = epoch + 17 * k * D;
      expect(demoFollowers(start + D, [])).toBeLessThan(demoFollowers(start, []));
    }
  });

  it("a post adds exactly its jump by p+48h", () => {
    const H = 3_600_000;
    const p = 1_800_000_000_000;
    const jump = 30 + (p % 7) * 6;
    expect(demoFollowers(p + 48 * H, [p]) - demoFollowers(p + 48 * H, [])).toBe(jump);
    expect(demoFollowers(p + 24 * H, [p]) - demoFollowers(p + 24 * H, [])).toBe(jump / 2);
    expect(demoFollowers(p - 1, [p]) - demoFollowers(p - 1, [])).toBe(0);
  });

  it("followers are continuous at 15 minute steps and deterministic", () => {
    const posts = [1_800_000_000_000, 1_800_000_000_000 + 180_000];
    for (let t = 1_799_000_000_000; t < 1_801_000_000_000; t += 15 * 60_000) {
      expect(Math.abs(demoFollowers(t + 15 * 60_000, posts) - demoFollowers(t, posts))).toBeLessThanOrEqual(3);
    }
    expect(demoFollowers(1_800_000_000_000, posts)).toBe(demoFollowers(1_800_000_000_000, posts));
  });
});

describe('demoComments', () => {
  it('is empty at age 0', () => {
    expect(demoComments(7, 0)).toEqual([]);
  });
  it('is stable, bounded and well formed', () => {
    const a = demoComments(7, 30);
    expect(a.length).toBeGreaterThanOrEqual(1);
    expect(a.length).toBeLessThanOrEqual(6);
    expect(demoComments(7, 30)).toEqual(a);
    expect(a.every((c) => c.likeCount >= 0)).toBe(true);
    expect(new Set(a.map((c) => c.id)).size).toBe(a.length);
  });
});

describe("demoBatchCutoff", () => {
  const M = 1_800_000_000_000;
  const MIN = 60_000;
  it("returns since until a batch has landed", () => {
    expect(demoBatchCutoff(M, M + 2 * MIN)).toBe(M);
    expect(demoBatchCutoff(M, M + 14 * MIN)).toBe(M);
  });
  it("returns the newest landed batch end", () => {
    expect(demoBatchCutoff(M, M + 15 * MIN)).toBe(M + 12 * MIN);
    expect(demoBatchCutoff(M, M + 27 * MIN)).toBe(M + 24 * MIN);
  });
});
