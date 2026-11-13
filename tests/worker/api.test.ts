import { env as baseEnv } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/worker/api";
import type { Env } from "../../src/worker/env";
import type { AccountOverview, HealthResponse, PostDetail, PostSummary, RefreshResponse } from "../../src/shared/api-types";

const MIN = 60_000;
const db = baseEnv.DB;
const demoEnv: Env = { ...(baseEnv as Env), DEMO_MODE: "true" };
const prodEnv: Env = { ...(baseEnv as Env), DEMO_MODE: undefined, ALLOW_UNAUTHENTICATED: "true" };
const app = createApp();
const get = (path: string, e: Env = demoEnv) => app.request(path, {}, e);

async function addPost(id: string, postedAt: number, status = "tracking") {
  await db
    .prepare("INSERT OR IGNORE INTO account (id, ig_user_id, username, created_at) VALUES (1, 'u', 'creator', 0)")
    .run();
  await db
    .prepare(
      "INSERT INTO media (id, account_id, media_product_type, caption, posted_at, detected_at, status) VALUES (?, 1, 'REELS', 'cap', ?, ?, ?)",
    )
    .bind(id, postedAt, postedAt, status)
    .run();
}
async function addSnap(id: string, postedAt: number, ageMin: number, views: number) {
  const t = postedAt + ageMin * MIN;
  await db
    .prepare(
      "INSERT INTO media_snapshot (media_id, captured_at, capture_minute, minutes_since_post, views, reach, likes, comments, shares, saved, total_interactions, follows, profile_visits, raw) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 0, '{}')",
    )
    .bind(id, t, Math.floor(t / MIN), ageMin, views, views)
    .run();
}

beforeEach(async () => {
  for (const t of [
    "media_snapshot",
    "account_snapshot",
    "account_profile_snapshot",
    "capture_gap",
    "media",
    "demo_media",
    "account",
  ]) {
    await db.prepare(`DELETE FROM ${t}`).run();
  }
});

describe("health", () => {
  it("has the HealthResponse shape (no account)", async () => {
    const res = await get("/api/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as HealthResponse;
    expect(body).toEqual({ ok: true, demo: true, lastTickAt: null, lastError: null, tokenExpiresAt: null });
  });

  it("not ok when last tick is stale outside demo, or errored", async () => {
    await db
      .prepare(
        "INSERT INTO account (id, ig_user_id, username, created_at, last_tick_at, token_expires_at) VALUES (1,'u','c',0,?,5)",
      )
      .bind(Date.now() - 10 * MIN)
      .run();
    expect(((await (await get("/api/health", prodEnv)).json()) as HealthResponse).ok).toBe(false);
    expect(((await (await get("/api/health", demoEnv)).json()) as HealthResponse).ok).toBe(true);
    await db.prepare("UPDATE account SET last_tick_at = ?, last_error = 'boom'").bind(Date.now()).run();
    const b = (await (await get("/api/health", prodEnv)).json()) as HealthResponse;
    expect(b.ok).toBe(false);
    expect(b.lastError).toBe("boom");
    expect(b.tokenExpiresAt).toBe(5);
  });
});

describe("posts", () => {
  it("lists newest first", async () => {
    const now = Date.now();
    await addPost("old", now - 5 * 86_400_000, "complete");
    await addPost("new", now - 10 * MIN);
    await addSnap("new", now - 10 * MIN, 3, 40);
    const list = (await (await get("/api/posts")).json()) as PostSummary[];
    expect(list.map((p) => p.id)).toEqual(["new", "old"]);
    expect(list[0].captureCount).toBe(1);
    expect(list[0].latest?.views).toBe(40);
    expect(list[1].latest).toBeNull();
  });

  it("lists 20 posts with one D1 query, with correct latest/capture/gap values", async () => {
    const now = Date.now();
    for (let i = 0; i < 20; i++) {
      const postedAt = now - (i + 1) * 120 * MIN;
      await addPost(`p${i}`, postedAt);
      if (i % 2 === 0) {
        await addSnap(`p${i}`, postedAt, 1, 10 + i);
        await addSnap(`p${i}`, postedAt, 2, 20 + i);
        await db.prepare("INSERT INTO capture_gap (media_id, expected_at, reason) VALUES (?, ?, 'missed_poll')").bind(`p${i}`, postedAt).run();
      }
    }
    let prepares = 0;
    const counting = new Proxy(baseEnv.DB, {
      get(t, k) {
        const v = Reflect.get(t, k, t);
        if (k === "prepare") return (sql: string) => (prepares++, v.call(t, sql));
        return typeof v === "function" ? v.bind(t) : v;
      },
    });
    const res = await app.request("/api/posts", {}, { ...demoEnv, DB: counting });
    expect(res.status).toBe(200);
    const list = (await res.json()) as PostSummary[];
    expect(prepares).toBe(1);
    expect(list).toHaveLength(20);
    expect(list[0]).toMatchObject({ id: "p0", captureCount: 2, gapCount: 1 });
    expect(list[0]!.latest?.views).toBe(20);
    expect(list[1]).toMatchObject({ id: "p1", captureCount: 0, gapCount: 0, latest: null });
    expect(list[0]!.postedAt).toBeGreaterThan(list[19]!.postedAt);
  });

  it("404 for unknown post", async () => {
    expect((await get("/api/posts/nope")).status).toBe(404);
  });

  it("post with no snapshots", async () => {
    const now = Date.now();
    await addPost("p", now - 2 * MIN);
    const d = (await (await get("/api/posts/p")).json()) as PostDetail;
    expect(d.minute).toHaveLength(60);
    expect(d.minute.every((r) => r.quality === "gap")).toBe(true);
    expect(d.fiveMin).toEqual([]);
    expect(d.hourly).toEqual([]);
    expect(Object.values(d.traction).every((v) => v === null)).toBe(true);
    expect(d.post.latest).toBeNull();
  });

  it("returns only buckets that have started", async () => {
    const now = Date.now();
    const postedAt = now - 98 * MIN;
    await addPost("p", postedAt);
    await addSnap("p", postedAt, 1, 10);
    await addSnap("p", postedAt, 60, 100);
    await addSnap("p", postedAt, 95, 200);
    const d = (await (await get("/api/posts/p")).json()) as PostDetail;
    expect(d.fiveMin.length).toBe(8); // starts 60..95
    expect(d.fiveMin.every((b) => b.start < 98)).toBe(true);
    expect(d.hourly).toEqual([]);
  });
});

describe("account overview", () => {
  it("assembles followers and recent views", async () => {
    const now = Date.now();
    await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1,'u','creator',0)").run();
    const prof = (t: number, f: number) =>
      db
        .prepare("INSERT INTO account_profile_snapshot VALUES (1, ?, ?, ?, 1, 9)")
        .bind(t, Math.floor(t / MIN), f)
        .run();
    await prof(now - 40 * 86_400_000, 1);
    await prof(now - 2 * 86_400_000, 100);
    await prof(now - MIN, 110);
    const ins = (t: number, label: string, v: number) =>
      db
        .prepare("INSERT INTO account_snapshot VALUES (1, ?, ?, 777, ?, 'views', ?, ?, '{}')")
        .bind(t, Math.floor(t / MIN), t, label, v)
        .run();
    await ins(now - MIN, "FOLLOWER", 5);
    await ins(now - MIN, "NON_FOLLOWER", 7);
    const o = (await (await get("/api/account/overview")).json()) as AccountOverview;
    expect(o.username).toBe("creator");
    expect(o.followers.map((f) => f.count)).toEqual([100, 110]);
    expect(o.latestFollowers).toBe(110);
    expect(o.mediaCount).toBe(9);
    expect(o.recentViews).toEqual({ follower: 5, nonFollower: 7, windowSince: 777 });
  });

  it("empty account", async () => {
    const o = (await (await get("/api/account/overview")).json()) as AccountOverview;
    expect(o).toEqual({ username: null, followers: [], latestFollowers: null, mediaCount: null, recentViews: null });
  });
});

describe("demo routes", () => {
  it("404 when DEMO_MODE unset", async () => {
    const r1 = await app.request("/api/demo/simulate-post", { method: "POST" }, prodEnv);
    const r2 = await app.request("/api/demo/tick", { method: "POST" }, prodEnv);
    expect(r1.status).toBe(404);
    expect(r2.status).toBe(404);
  });

  it("simulate-post inserts a demo_media row", async () => {
    const res = await app.request("/api/demo/simulate-post", { method: "POST" }, demoEnv);
    expect(res.status).toBe(200);
    const { id } = (await res.json()) as { id: string };
    expect(id).toMatch(/^demo-\d+/);
    const row = await db.prepare("SELECT * FROM demo_media WHERE id = ?").bind(id).first<any>();
    expect(Number.isInteger(row.seed)).toBe(true);
    expect(["REELS", "FEED"]).toContain(row.media_product_type);
  });

  it("tick detects the simulated post", async () => {
    const { id } = (await (
      await app.request("/api/demo/simulate-post", { method: "POST" }, demoEnv)
    ).json()) as { id: string };
    const res = await app.request("/api/demo/tick", { method: "POST" }, demoEnv);
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).newMedia).toContain(id);
  });
});

describe("refresh", () => {
  const post = (e: Env = demoEnv) => app.request("/api/refresh", { method: "POST" }, e);
  const addDemo = (id: string, postedAt: number) =>
    db
      .prepare("INSERT INTO demo_media (id, posted_at, seed, media_product_type, caption) VALUES (?, ?, 1, 'REELS', 'c')")
      .bind(id, postedAt)
      .run();

  it("refresh detects a new post", async () => {
    await addDemo("demo-r1", Date.now() - MIN);
    const res = await post();
    expect(res.status).toBe(200);
    const body = (await res.json()) as RefreshResponse;
    expect(body.ok).toBe(true);
    expect(body.skipped).toBe(false);
    expect(body.newMedia).toContain("demo-r1");
    expect(body.error).toBeNull();
    expect(typeof body.checkedAt).toBe("number");
    const row = await db.prepare("SELECT id FROM media WHERE id = ?").bind("demo-r1").first();
    expect(row).not.toBeNull();
  });

  it("refresh is throttled within 15s", async () => {
    await addDemo("demo-r2", Date.now() - MIN);
    await post();
    const count = async () =>
      (await db.prepare("SELECT COUNT(*) AS n FROM media_snapshot").first<{ n: number }>())!.n;
    const before = await count();
    const lastTick = (await db.prepare("SELECT last_tick_at AS t FROM account").first<{ t: number }>())!.t;
    const body = (await (await post()).json()) as RefreshResponse;
    expect(body).toMatchObject({ ok: true, skipped: true, newMedia: [], checkedAt: lastTick });
    expect(await count()).toBe(before);
  });

  it("refresh runs again after throttle expires", async () => {
    await post();
    await db.prepare("UPDATE account SET last_tick_at = ?").bind(Date.now() - 16_000).run();
    const body = (await (await post()).json()) as RefreshResponse;
    expect(body.skipped).toBe(false);
  });

  it("refresh requires auth", async () => {
    const locked: Env = { ...(baseEnv as Env), DEMO_MODE: undefined, ALLOW_UNAUTHENTICATED: undefined, CF_ACCESS_AUD: undefined };
    expect((await post(locked)).status).toBe(503);
  });
});
