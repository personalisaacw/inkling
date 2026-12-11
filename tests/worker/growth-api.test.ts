import { env as baseEnv } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/worker/api";
import type { Env } from "../../src/worker/env";
import type { GrowthResponse } from "../../src/shared/api-types";

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const PIN = Math.floor(1_800_050_000_000 / HOUR) * HOUR + 30 * MIN;
const db = baseEnv.DB;
const demoEnv: Env = { ...(baseEnv as Env), DEMO_MODE: "true" };
const app = createApp();
const get = async (path: string) => (await (await app.request(path, {}, demoEnv)).json()) as GrowthResponse;

async function addAccount(tz: string | null = null) {
  await db
    .prepare("INSERT OR IGNORE INTO account (id, ig_user_id, username, created_at, time_zone) VALUES (1, 'u', 'creator', 0, ?)")
    .bind(tz)
    .run();
}
async function addHour(hour: number, followers: number, source = "recorded") {
  await addAccount();
  await db.prepare("INSERT INTO follower_hour (account_id, hour, followers, source) VALUES (1, ?, ?, ?)").bind(hour, followers, source).run();
}
/** One hourly row per hour from `from` to the PIN hour, rising linearly from `start` by `perDay`. */
async function fillHours(days: number, start: number, perDay: number) {
  const last = Math.floor(PIN / HOUR) * HOUR;
  const first = last - days * DAY;
  for (let h = first; h <= last; h += HOUR) await addHour(h, Math.round(start + ((h - first) / DAY) * perDay));
}
async function addPost(id: string, postedAt: number, type = "REELS") {
  await addAccount();
  await db
    .prepare("INSERT INTO media (id, account_id, media_product_type, caption, posted_at, detected_at, status) VALUES (?, 1, ?, 'c', ?, ?, 'complete')")
    .bind(id, type, postedAt, postedAt)
    .run();
}
async function addSnap(t: number, followers: number | null) {
  await addAccount();
  await db
    .prepare("INSERT INTO account_profile_snapshot (account_id, captured_at, capture_minute, followers_count) VALUES (1, ?, ?, ?)")
    .bind(t, Math.floor(t / MIN), followers)
    .run();
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(PIN);
  for (const t of ["follower_hour", "account_profile_snapshot", "media", "account"]) await db.prepare(`DELETE FROM ${t}`).run();
});
afterEach(() => vi.useRealTimers());

describe("GET /api/growth", () => {
  it("answers with nothing when there is no account", async () => {
    const b = await get("/api/growth");
    expect(b).toMatchObject({ current: null, change: null, points: [], moments: [], posts: [], days: [], enabledRanges: ["week"], range: "week", tz: "UTC" });
  });

  it("answers with nothing when the account has no data", async () => {
    await addAccount();
    const b = await get("/api/growth");
    expect(b).toMatchObject({ current: null, points: [], moments: [], enabledRanges: ["week"], firstPointAt: null });
  });

  it("falls back to week with 8 days of data and is still learning", async () => {
    await fillHours(8, 50, 1);
    const b = await get("/api/growth?range=month");
    expect(b.range).toBe("week");
    expect(b.enabledRanges).toEqual(["week", "all"]);
    expect(b.comparison).toEqual({ kind: "learning", have: 8, need: 21 });
  });

  it("validates range and time zone", async () => {
    await fillHours(8, 50, 1);
    expect((await get("/api/growth?range=bogus")).range).toBe("week");
    expect((await get("/api/growth?tz=Not/AZone")).tz).toBe("UTC");
    expect((await get("/api/growth?tz=America/Toronto")).tz).toBe("America/Toronto");
  });

  it("groups days in the requested zone", async () => {
    // 02:00 UTC is still the previous evening in Toronto.
    const midnightUtc = Math.floor(PIN / DAY) * DAY;
    await addHour(midnightUtc - 2 * HOUR, 10);
    await addHour(midnightUtc + 2 * HOUR, 12);
    const utc = await get("/api/growth?tz=UTC");
    const tor = await get("/api/growth?tz=America/Toronto");
    expect(utc.days.length).toBe(2);
    expect(tor.days.length).toBe(1);
    expect(tor.days[0].followers).toBe(12);
  });

  it("finds a reel moment and lists the post with its type", async () => {
    const postedAt = PIN - 3 * DAY;
    await fillHours(8, 50, 1);
    await addPost("r1", postedAt, "REELS");
    await addSnap(postedAt - 10 * MIN, 100);
    await addSnap(postedAt + 48 * HOUR, 107);
    const b = await get("/api/growth");
    expect(b.moments[0]).toMatchObject({ change: 7, postIds: ["r1"], inProgress: false });
    expect(b.posts).toEqual([{ id: "r1", postedAt, type: "reel", thumbnailUrl: null }]);
  });

  it("gives no moment when the start snapshot has no follower count", async () => {
    const postedAt = PIN - 3 * DAY;
    await fillHours(8, 50, 1);
    await addPost("r1", postedAt);
    await addSnap(postedAt - 10 * MIN, null);
    await addSnap(postedAt + 48 * HOUR, 107);
    expect((await get("/api/growth")).moments).toEqual([]);
  });

  it("marks rebuilt history and keeps the first recorded hour apart", async () => {
    const base = Math.floor(PIN / HOUR) * HOUR - 3 * DAY;
    await addHour(base, 40, "rebuilt");
    await addHour(base + DAY, 42, "rebuilt");
    await addHour(base + 2 * DAY, 45, "recorded");
    const b = await get("/api/growth");
    expect(b.firstPointAt).toBe(base);
    expect(b.firstRecordedAt).toBe(base + 2 * DAY);
    expect(b.hasRebuilt).toBe(true);
  });

  it("summarises the last 7 days for Home", async () => {
    // Make the last 7 days rise by 13 to 58.
    const last = Math.floor(PIN / HOUR) * HOUR;
    await db.prepare("DELETE FROM follower_hour").run();
    for (let h = last - 8 * DAY; h <= last; h += HOUR) {
      await addHour(h, h < last - 7 * DAY ? 40 : h === last ? 58 : 45);
    }
    const b = await get("/api/growth");
    expect(b.homeSummary).toEqual({ current: 58, change7d: 13, sinceStart: false });
  });

  it("flags short histories on Home", async () => {
    await fillHours(3, 50, 1);
    expect((await get("/api/growth")).homeSummary.sinceStart).toBe(true);
  });

  it("lists days newest first with no change on the oldest", async () => {
    await fillHours(5, 50, 2);
    const b = await get("/api/growth");
    const dates = b.days.map((d) => d.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(b.days[b.days.length - 1].change).toBeNull();
    expect(b.days[0].change).not.toBeNull();
  });

  describe("moment snapshot rules", () => {
    const postedAt = PIN - 3 * DAY;
    const target = postedAt + 48 * HOUR;
    beforeEach(async () => {
      await fillHours(8, 50, 1);
    });

    it("anchors the end on the snapshot nearest +48h", async () => {
      await addPost("r1", postedAt);
      await addSnap(postedAt - 10 * MIN, 100);
      await addSnap(target - 40 * MIN, 103);
      await addSnap(target + 10 * MIN, 108);
      expect((await get("/api/growth")).moments[0]).toMatchObject({ change: 8, end: target + 10 * MIN });
    });

    it("ignores an end snapshot more than an hour from +48h", async () => {
      await addPost("r1", postedAt);
      await addSnap(postedAt - 10 * MIN, 100);
      await addSnap(target + 90 * MIN, 120);
      expect((await get("/api/growth")).moments).toEqual([]);
    });

    it("uses the latest snapshot while a post is under 48h old", async () => {
      const t0 = PIN - DAY;
      await addPost("r1", t0);
      await addSnap(t0 - 10 * MIN, 100);
      await addSnap(PIN - 3 * HOUR, 104);
      await addSnap(PIN - HOUR, 105);
      expect((await get("/api/growth")).moments[0]).toMatchObject({ change: 5, inProgress: true, end: PIN - HOUR });
    });

    it("treats posts 5 minutes apart as one moment ending 48h after the second", async () => {
      await addPost("r1", postedAt);
      await addPost("r2", postedAt + 5 * MIN);
      await addSnap(postedAt - 10 * MIN, 100);
      await addSnap(postedAt + 48 * HOUR, 104);
      await addSnap(postedAt + 5 * MIN + 48 * HOUR, 110);
      const b = await get("/api/growth");
      expect(b.moments).toHaveLength(1);
      expect(b.moments[0]).toMatchObject({ postIds: ["r1", "r2"], change: 10 });
    });

    it("skips a snapshot captured seconds after the post and uses the earlier one", async () => {
      await addPost("r1", postedAt);
      await addSnap(postedAt - 10 * MIN, 100);
      await addSnap(postedAt + 20_000, 999);
      await addSnap(target, 107);
      expect((await get("/api/growth")).moments[0]).toMatchObject({ change: 7, start: postedAt - 10 * MIN });
    });
  });
});
