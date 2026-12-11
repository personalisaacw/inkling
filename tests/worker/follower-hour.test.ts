import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import migrationSql from "../../migrations/0009_follower_growth.sql?raw";
import {
  FIRST_FOLLOWER_HOUR_SQL,
  FIRST_RECORDED_HOUR_SQL,
  FOLLOWER_HOUR_BACKFILL_SQL,
  FOLLOWER_HOURS_SQL,
  HOUR_MS,
  insertProfileSnapshot,
  upsertFollowerHour,
} from "../../src/worker/db";

const db = env.DB;
const H = 500_000 * HOUR_MS;
const profile = (followersCount: number | null) => ({ id: "1", username: "u", followersCount, followsCount: 1, mediaCount: 2 });
const rows = async () =>
  (await db.prepare(FOLLOWER_HOURS_SQL).bind(1, 0).all<{ hour: number; followers: number; source: string }>()).results;

beforeEach(async () => {
  await db.prepare("DELETE FROM follower_hour").run();
  await db.prepare("DELETE FROM account_profile_snapshot").run();
});

describe("follower_hour backfill", () => {
  it("keeps the migration file and the exported statement identical", () => {
    expect(migrationSql).toContain(FOLLOWER_HOUR_BACKFILL_SQL);
  });

  it("writes one recorded row per hour with the hour's last non-null count", async () => {
    const ins = (min: number, f: number | null) =>
      db
        .prepare(
          "INSERT INTO account_profile_snapshot (account_id, captured_at, capture_minute, followers_count) VALUES (1, ?, ?, ?)",
        )
        .bind(min * 60_000, min, f)
        .run();
    const m = (H / 60_000);
    await ins(m + 1, 100);
    await ins(m + 2, null);
    await ins(m + 3, 102);
    await ins(m + 4, null);
    await ins(m + 61, 103);
    await db.prepare(FOLLOWER_HOUR_BACKFILL_SQL).run();
    expect((await rows()).map((r) => [r.hour, r.followers, r.source])).toEqual([
      [H, 102, "recorded"],
      [H + HOUR_MS, 103, "recorded"],
    ]);
  });
});

describe("insertProfileSnapshot follower_hour write", () => {
  it("records the hour and replaces with a later capture in the same hour", async () => {
    await insertProfileSnapshot(db, 1, H + 5 * 60_000, profile(58));
    expect(await rows()).toEqual([{ hour: H, followers: 58, source: "recorded" }]);
    await insertProfileSnapshot(db, 1, H + 20 * 60_000, profile(59));
    expect(await rows()).toEqual([{ hour: H, followers: 59, source: "recorded" }]);
  });

  it("writes nothing for a null count", async () => {
    await insertProfileSnapshot(db, 1, H + 5 * 60_000, profile(null));
    expect(await rows()).toEqual([]);
    await insertProfileSnapshot(db, 1, H + 6 * 60_000, profile(58));
    await insertProfileSnapshot(db, 1, H + 7 * 60_000, profile(null));
    expect(await rows()).toEqual([{ hour: H, followers: 58, source: "recorded" }]);
  });
});

describe("upsertFollowerHour", () => {
  it("never lets a rebuilt value replace a recorded one", async () => {
    await upsertFollowerHour(db, 1, H, 10, "recorded");
    await upsertFollowerHour(db, 1, H, 99, "rebuilt");
    expect(await rows()).toEqual([{ hour: H, followers: 10, source: "recorded" }]);
  });

  it("lets a recorded value replace a rebuilt one, and rebuilt replace rebuilt", async () => {
    await upsertFollowerHour(db, 1, H, 5, "rebuilt");
    await upsertFollowerHour(db, 1, H, 6, "rebuilt");
    expect(await rows()).toEqual([{ hour: H, followers: 6, source: "rebuilt" }]);
    await upsertFollowerHour(db, 1, H, 10, "recorded");
    expect(await rows()).toEqual([{ hour: H, followers: 10, source: "recorded" }]);
  });

  it("finds the first hour and first recorded hour", async () => {
    await upsertFollowerHour(db, 1, H, 5, "rebuilt");
    await upsertFollowerHour(db, 1, H + HOUR_MS, 7, "recorded");
    expect((await db.prepare(FIRST_FOLLOWER_HOUR_SQL).bind(1).first<{ h: number }>())?.h).toBe(H);
    const r = await db.prepare(FIRST_RECORDED_HOUR_SQL).bind(1).first<{ h: number; followers: number }>();
    expect(r).toEqual({ h: H + HOUR_MS, followers: 7 });
  });
});
