import { env as baseEnv } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { loadGrowth, growthFromHours } from "../../src/worker/growth";
import { defaultRange, enabledRanges, rangeStart, utcOffsetsBetween, type GrowthRange, type HourPoint } from "../../src/shared/growth";
import { countingDb } from "./countingDb";
import { growthFollowerHoursSql } from "../../src/worker/db";

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const db = baseEnv.DB;
const RANGES: GrowthRange[] = ["week", "month", "3months", "all"];
const ZONES = ["America/Toronto", "Australia/Lord_Howe", "America/Havana", "Asia/Kolkata", "UTC"];
const NOWS = [
  Math.floor(1_800_050_000_000 / HOUR) * HOUR + 30 * MIN, // Jan 2027
  Date.UTC(2027, 2, 14, 12, 40), // just after Toronto/Havana spring-forward
  Date.UTC(2027, 9, 31, 3, 5), // around the autumn changes in the south and north
];

/** Small seeded PRNG so a failure reproduces. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

interface Row {
  hour: number;
  followers: number;
  source: "recorded" | "rebuilt";
}

/** Hourly history ending at `now`: starts mid-day, random multi-day gaps, ~10% rebuilt rows mixed through every day. */
function history(days: number, now: number, seed: number): Row[] {
  const r = rng(seed);
  const last = Math.floor(now / HOUR) * HOUR;
  const first = last - days * DAY + Math.floor(r() * 23) * HOUR;
  const rows: Row[] = [];
  let f = 100;
  let gapLeft = 0;
  for (let h = first; h <= last; h += HOUR) {
    if (gapLeft > 0) {
      gapLeft--;
      continue;
    }
    if (r() < 0.004) {
      gapLeft = Math.floor(r() * 24 * 4); // up to ~4 days
      continue;
    }
    if (r() < 0.05) continue; // single missing hours
    f += Math.floor(r() * 5) - 1;
    const rebuilt = r() < 0.1 || h < first + 2 * DAY;
    rows.push({ hour: h, followers: f, source: rebuilt ? "rebuilt" : "recorded" });
  }
  return rows;
}

async function seed(rows: Row[], tz: string) {
  for (const t of ["follower_hour", "account_profile_snapshot", "media", "account"]) await db.prepare(`DELETE FROM ${t}`).run();
  await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at, time_zone) VALUES (1, 'u', 'creator', 0, ?)").bind(tz).run();
  for (let i = 0; i < rows.length; i += 2000) {
    await db
      .prepare("INSERT INTO follower_hour (account_id, hour, followers, source) SELECT 1, json_extract(value,'$[0]'), json_extract(value,'$[1]'), json_extract(value,'$[2]') FROM json_each(?)")
      .bind(JSON.stringify(rows.slice(i, i + 2000).map((x) => [x.hour, x.followers, x.source])))
      .run();
  }
}

function expected(rows: Row[], range: GrowthRange, tz: string, now: number) {
  const hours: HourPoint[] = rows.map((r) => ({ hour: r.hour, followers: r.followers, rebuilt: r.source === "rebuilt" }));
  const firstPointAt = hours[0].hour;
  const enabled = enabledRanges(firstPointAt, now);
  const resolved = enabled.includes(range) ? range : defaultRange(enabled, null);
  return { resolved, firstPointAt, h: growthFromHours(hours, resolved, tz, now, firstPointAt) };
}

beforeEach(async () => {
  for (const t of ["follower_hour", "account_profile_snapshot", "media", "account"]) await db.prepare(`DELETE FROM ${t}`).run();
});

describe("follower hours window", () => {
  describe("equivalence", () => {
    for (const tz of ZONES) {
      for (const [ni, now] of NOWS.entries()) {
        for (const days of [9, 45, 120, 400]) {
          it(`${tz} now#${ni} ${days} days: same as reading every hour`, async () => {
            const rows = history(days, now, days * 31 + ni * 7 + tz.length);
            await seed(rows, tz);
            for (const range of RANGES) {
              const e = expected(rows, range, tz, now);
              const got = await loadGrowth(db, range, null, now);
              expect(got.range).toBe(e.resolved);
              expect(got.firstPointAt).toBe(e.firstPointAt);
              expect(got.rangeStartAt).toBe(rangeStart(e.resolved, e.firstPointAt, now));
              expect(got.points).toEqual(e.h.points);
              expect(got.current).toBe(e.h.current);
              expect(got.change).toBe(e.h.change);
              expect(got.comparison).toEqual(e.h.comparison);
              expect(got.days).toEqual(e.h.days);
              expect(got.hasRebuilt).toBe(e.h.hasRebuilt);
              expect(got.homeSummary.current).toBe(e.h.current);
              expect(got.homeSummary.change7d).toBe(e.h.change7d);
            }
          });
        }
      }
    }
  });

  describe("sparse history around offset changes", () => {
    // Days split by a clock change, with most hours missing, are where "last hour of the day under one offset" can pick the wrong hour.
    for (const tz of ZONES.filter((z) => z !== "UTC" && z !== "Asia/Kolkata")) {
      it(`${tz}: same as reading every hour`, async () => {
        const { transitions } = utcOffsetsBetween(tz, Date.UTC(2027, 0, 1), Date.UTC(2028, 0, 1));
        let seedN = 1;
        for (const tr of transitions) {
          for (const dayAfter of [0, 1, 2, 10, 30]) {
            const now = Math.floor((tr + dayAfter * DAY) / HOUR) * HOUR + 17 * MIN;
            for (const keep of [0.1, 0.3]) {
              const r = rng(seedN++);
              const rows = history(40, now, seedN).filter(() => r() < keep);
              if (rows.length < 3) continue;
              await seed(rows, tz);
              for (const range of RANGES) {
                const e = expected(rows, range, tz, now);
                const got = await loadGrowth(db, range, null, now);
                expect([tz, dayAfter, keep, range, got.points, got.days, got.comparison, got.current, got.homeSummary.change7d]).toEqual([
                  tz, dayAfter, keep, range, e.h.points, e.h.days, e.h.comparison, e.h.current, e.h.change7d,
                ]);
              }
            }
          }
        }
      });
    }
  });

  it("reads fewer rows", async () => {
    const now = NOWS[0];
    const rows = history(400, now, 99);
    await seed(rows, "America/Toronto");
    const c = countingDb(db);
    await loadGrowth(c.db, "week", null, now);
    expect(rows.length).toBeGreaterThan(7000);
    // Hours returned to the worker (the only other rows are account/first-hour/posts bookkeeping, a handful).
    expect(c.stats.rows).toBeLessThan(rows.length * 0.25);
    expect(c.stats.count).toBeLessThanOrEqual(2);
  });

  describe("utcOffsetsBetween", () => {
    it("Toronto over 2027 has two offsets and two changes", () => {
      const r = utcOffsetsBetween("America/Toronto", Date.UTC(2027, 0, 1), Date.UTC(2028, 0, 1));
      expect([...r.offsets].sort((a, b) => a - b)).toEqual([-5 * HOUR, -4 * HOUR]);
      expect(r.transitions).toHaveLength(2);
      expect(r.transitions[0]).toBe(Date.UTC(2027, 2, 14, 7)); // 02:00 EST
      expect(r.transitions[1]).toBe(Date.UTC(2027, 10, 7, 6)); // 02:00 EDT
    });
    it("Kolkata has one offset and no changes", () => {
      expect(utcOffsetsBetween("Asia/Kolkata", Date.UTC(2027, 0, 1), Date.UTC(2028, 0, 1))).toEqual({ offsets: [5.5 * HOUR], transitions: [] });
    });
    it("Lord Howe has a half-hour change", () => {
      const r = utcOffsetsBetween("Australia/Lord_Howe", Date.UTC(2027, 0, 1), Date.UTC(2028, 0, 1));
      expect([...r.offsets].sort((a, b) => a - b)).toEqual([10.5 * HOUR, 11 * HOUR]);
      expect(r.transitions).toHaveLength(2);
    });
  });
});

describe("growthFollowerHoursSql", () => {
  it("needs at least one offset", () => {
    expect(() => growthFollowerHoursSql([], [[0, 1]])).toThrow("needs at least one offset");
  });
  it("flags every offset and keeps the ranges", () => {
    const sql = growthFollowerHoursSql([0, 3600000], [[5, 9]]);
    expect(sql).toContain("AS k0");
    expect(sql).toContain("AS k1");
    expect(sql).toContain("(hour >= 5 AND hour <= 9)");
  });
});
