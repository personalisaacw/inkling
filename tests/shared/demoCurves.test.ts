import { describe, expect, it } from "vitest";
import {
  demoAccountViews,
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
    expect(demoFollowers(1_800_000_000_000 + 86_400_000 * 5)).toBeGreaterThan(
      demoFollowers(1_800_000_000_000),
    );
  });
});
