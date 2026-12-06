import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import {
  insertAccountSnapshots,
  lastAccountWindow,
  OVERVIEW_RECENT_VIEWS_SQL,
  POST_ACCOUNT_SQL,
} from "../../src/worker/db";

const db = env.DB;
const MIN = 60_000;
const W1 = 1_000 * MIN;
const W2 = W1 + 1_440 * MIN;

beforeEach(async () => {
  await db.prepare("DELETE FROM account_snapshot").run();
});

describe("account_snapshot keyed by window", () => {
  it("primary key is account_id, capture_minute, window_since, metric, breakdown_value", async () => {
    const { results } = await db
      .prepare("PRAGMA table_info(account_snapshot)")
      .all<{ name: string; pk: number }>();
    const pk = results.filter((r) => r.pk > 0).sort((a, b) => a.pk - b.pk).map((r) => r.name);
    expect(pk).toEqual(["account_id", "capture_minute", "window_since", "metric", "breakdown_value"]);
  });

  it("keeps two windows captured in the same minute as two points", async () => {
    const t = W2 + 5_000;
    await insertAccountSnapshots(db, 1, t, W1, W2, { follower: 10, nonFollower: 20 }, {});
    await insertAccountSnapshots(db, 1, t, W2, t, { follower: 1, nonFollower: 2 }, {});
    const n = await db.prepare("SELECT COUNT(*) n FROM account_snapshot").first<{ n: number }>();
    expect(n!.n).toBe(4);
    const m = Math.floor(t / MIN);
    const { results } = await db.prepare(POST_ACCOUNT_SQL).bind(1, m - 1, m + 1).all();
    expect(results).toEqual([
      { captured_at: t, window_since: W1, follower: 10, non_follower: 20 },
      { captured_at: t, window_since: W2, follower: 1, non_follower: 2 },
    ]);
  });
});

describe("OVERVIEW_RECENT_VIEWS_SQL", () => {
  it("returns the newest non-null row with as_of = first capture of those values", async () => {
    await insertAccountSnapshots(db, 1, W1 + 10 * MIN, W1, W2, { follower: 10, nonFollower: 20 }, {});
    await insertAccountSnapshots(db, 1, W1 + 20 * MIN, W1, W2, { follower: 10, nonFollower: 20 }, {});
    await insertAccountSnapshots(db, 1, W1 + 30 * MIN, W1, W2, { follower: null, nonFollower: null }, {});
    const r = await db.prepare(OVERVIEW_RECENT_VIEWS_SQL).bind(1, W1).first();
    expect(r).toEqual({ window_since: W1, follower: 10, non_follower: 20, as_of: W1 + 10 * MIN });
  });

  it("returns no row for a window with only null rows", async () => {
    await insertAccountSnapshots(db, 1, W2 + 10 * MIN, W2, W2 + 1, { follower: null, nonFollower: null }, {});
    const r = await db.prepare(OVERVIEW_RECENT_VIEWS_SQL).bind(1, W2).first();
    expect(r).toBeNull();
  });
});

describe("lastAccountWindow", () => {
  it("is null with no snapshots", async () => {
    expect(await lastAccountWindow(db, 1)).toBeNull();
  });

  it("returns the window_since of the newest snapshot", async () => {
    await insertAccountSnapshots(db, 1, W1 + 10 * MIN, W1, W2, { follower: 1, nonFollower: 2 }, {});
    await insertAccountSnapshots(db, 1, W2 + 10 * MIN, W2, W2 + MIN, { follower: 3, nonFollower: 4 }, {});
    expect(await lastAccountWindow(db, 1)).toBe(W2);
  });
});
