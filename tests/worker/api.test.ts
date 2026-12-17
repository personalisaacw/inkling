import { env as baseEnv } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/worker/api";
import type { Env } from "../../src/worker/env";
import { pacificMidnight } from "../../src/shared/schedule";
import { tokenHash } from "../../src/worker/token";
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
    "media_comment",
    "media_snapshot",
    "account_snapshot",
    "account_profile_snapshot",
    "follower_hour",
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

  it("has hourly buckets past 48 h but none at or past the 96 h capture end", async () => {
    const now = Date.now();
    const postedAt = now - 6000 * MIN;
    await addPost("p", postedAt, "complete");
    for (const age of [1, 60, 720, 1500, 2879, 3000, 5759, 5800, 5900]) await addSnap("p", postedAt, age, 100 + age);
    const d = (await (await get("/api/posts/p")).json()) as PostDetail;
    expect(d.hourly.some((b) => b.start >= 2880)).toBe(true);
    expect(d.hourly.some((b) => b.start >= 5760)).toBe(false);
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

describe("post detail comparison", () => {
  const base = Date.now() - 3 * 86_400_000;
  const detail = async (id: string) => (await (await get(`/api/posts/${id}`)).json()) as PostDetail;

  it("lists earlier posts at the same age, newest first", async () => {
    await addPost("A", base);
    await addPost("B", base + 1000 * MIN);
    await addPost("C", base + 2000 * MIN);
    await addSnap("A", base, 5, 100);
    await addSnap("A", base, 10, 200);
    await addSnap("B", base + 1000 * MIN, 5, 50);
    await addSnap("C", base + 2000 * MIN, 5, 80);
    await addSnap("C", base + 2000 * MIN, 7, 120);
    const d = await detail("C");
    expect(d.compareAgeMin).toBe(7);
    expect(d.points.length).toBe(2);
    expect(d.previous.map((p) => p.id)).toEqual(["B", "A"]);
    expect(d.previous[0].values.views).toBe(50);
    expect(d.previous[1].values.views).toBe(100);
    expect(d.comments).toEqual({ items: [], error: null, fetchedAt: null });
  });

  it("lists an earlier post with no snapshot at that age with null values", async () => {
    await addPost("A", base);
    await addPost("C", base + 1000 * MIN);
    await addSnap("A", base, 20, 100);
    await addSnap("C", base + 1000 * MIN, 5, 80);
    const d = await detail("C");
    expect(d.previous.map((p) => p.id)).toEqual(["A"]);
    expect(d.previous[0].values.views).toBeNull();
  });

  it("does not compare a post read past 48 h with an earlier post's 48 h final", async () => {
    await addPost("A", base, "complete");
    await addPost("B", base + 100 * MIN, "complete");
    await addPost("C", base + 5000 * MIN);
    await addSnap("A", base, 2880, 100);
    await addSnap("B", base + 100 * MIN, 3990, 200);
    await addSnap("C", base + 5000 * MIN, 4000, 300);
    const d = await detail("C");
    const byId = Object.fromEntries(d.previous.map((p) => [p.id, p.values.views]));
    expect(byId.A).toBeNull();
    expect(byId.B).toBe(200);
  });

  it("limits to the 15 newest earlier posts", async () => {
    for (let i = 0; i < 17; i++) await addPost(`E${i}`, base + i * 100 * MIN);
    await addPost("T", base + 5000 * MIN);
    await addSnap("T", base + 5000 * MIN, 5, 10);
    const d = await detail("T");
    expect(d.previous.length).toBe(15);
    const ids = d.previous.map((p) => p.id);
    expect(ids).not.toContain("E0");
    expect(ids).not.toContain("E1");
  });

  it("has no previous and no similar post when there are no earlier posts", async () => {
    await addPost("T", base);
    await addSnap("T", base, 5, 10);
    const d = await detail("T");
    expect(d.previous).toEqual([]);
    expect(d.similar).toBeNull();
  });

  it("finds the most similar earlier post by first-hour views", async () => {
    const at = (i: number) => base + i * 1000 * MIN;
    await addPost("X", at(0));
    await addPost("Y", at(1));
    await addPost("T", at(2));
    const xs = [10, 20, 30, 41];
    const ys = [1, 2, 3, 4];
    const ts = [10, 20, 30, 40];
    for (let m = 1; m <= 4; m++) {
      await addSnap("X", at(0), m, xs[m - 1]);
      await addSnap("Y", at(1), m, ys[m - 1]);
      await addSnap("T", at(2), m, ts[m - 1]);
    }
    await addSnap("X", at(0), 60, 500);
    await addSnap("Y", at(1), 60, 50);
    const d = await detail("T");
    expect(d.similar?.id).toBe("X");
    expect(d.similar!.match).toBeGreaterThan(0.9);
    expect(d.similar!.curve.length).toBe(61);
  });

  it("usual is the median curve of earlier posts, and pace uses a 15 min stretch at 30 min", async () => {
    const at = (i: number) => base + i * 1000 * MIN;
    await addPost("A", at(0));
    await addPost("B", at(1));
    await addPost("C", at(2));
    await addPost("D", at(3));
    await addPost("T", at(4));
    for (const [id, i, k] of [["A", 0, 1], ["B", 1, 2], ["C", 2, 3], ["D", 3, 100]] as const) {
      await addSnap(id, at(i), 1, k);
      await addSnap(id, at(i), 10, 10 * k);
      await addSnap(id, at(i), 60, 60 * k);
    }
    await addSnap("T", at(4), 1, 5);
    await addSnap("T", at(4), 15, 75);
    await addSnap("T", at(4), 30, 150);
    const d = (await detail("T")) as unknown as Record<string, any>;
    expect("usualCurve" in d).toBe(false);
    expect(d.usual.ages.length).toBeGreaterThan(0);
    expect(d.usual.ages.length).toBe(d.usual.views.length);
    const i10 = d.usual.ages.indexOf(10);
    expect(d.usual.views[i10]).toBeCloseTo(25); // median of 10, 20, 30, 1000, not the mean
    expect(d.pace.stretchMin).toBe(15);
    expect(d.pace.atAgeMin).toBe(30);
    expect(d.pace.final).toBe(false);
    expect(d.pace.mine).toBeCloseTo(75);
    expect(d.pace.usual).toBeCloseTo(15 * 2.5);
  });

  it("reads 48 h-era posts at their own end: the usual stops at 2880 and a complete post's pace is frozen there", async () => {
    const at = (i: number) => base + i * 10000 * MIN;
    const ends: Record<string, number[]> = { A: [2880.4], B: [2880.4], C: [2880.4], T: [2880.4] };
    const k: Record<string, number> = { A: 1, B: 2, C: 3, T: 4 };
    let i = 0;
    for (const id of ["A", "B", "C", "T"]) {
      await addPost(id, at(i), "complete");
      for (const a of [1.5, 2820.4, ...ends[id]]) await addSnap(id, at(i), a, Math.round(k[id] * a));
      i++;
    }
    const d = (await detail("T")) as unknown as Record<string, any>;
    expect(d.usual.ages[d.usual.ages.length - 1]).toBe(2880);
    expect(d.pace.final).toBe(true);
    expect(d.pace.atAgeMin).toBeCloseTo(2880.4);
    expect(d.pace.stretchMin).toBe(360);
    expect(d.pace.ratio).toBeCloseTo(2, 0); // median of 1, 2, 3 is 2; T gains 4 per minute
  });

  it("a still-tracking post at 2880 is not final", async () => {
    const at = (i: number) => base + i * 10000 * MIN;
    await addPost("T", at(0));
    await addSnap("T", at(0), 1.5, 5);
    await addSnap("T", at(0), 2880, 900);
    const d = (await detail("T")) as unknown as Record<string, any>;
    expect(d.pace.final).toBe(false);
  });

  it("the usual curve runs past 48 h when 3+ earlier posts have data there", async () => {
    const at = (i: number) => base + i * 10000 * MIN;
    let i = 0;
    for (const id of ["A", "B", "C", "T"]) {
      await addPost(id, at(i), "complete");
      for (const a of [1.5, 2820.4, 2880.4, 3000.4, 5760.4]) await addSnap(id, at(i), a, Math.round((i + 1) * a));
      i++;
    }
    const d = (await detail("T")) as unknown as Record<string, any>;
    expect(d.usual.ages[d.usual.ages.length - 1]).toBe(5760);
    expect(d.pace.final).toBe(true);
    expect(d.pace.atAgeMin).toBe(5760);
  });

  it("usual is null with fewer than 3 earlier posts", async () => {
    const at = (i: number) => base + i * 1000 * MIN;
    await addPost("A", at(0));
    await addPost("B", at(1));
    await addPost("T", at(2));
    await addSnap("A", at(0), 10, 100);
    await addSnap("B", at(1), 10, 200);
    await addSnap("T", at(2), 10, 50);
    const d = await detail("T");
    expect(d.usual).toBeNull();
    expect(d.pace?.ratio).toBeNull();
  });

  it("has no similar post when the target is too young", async () => {
    await addPost("X", base);
    await addPost("T", base + 1000 * MIN);
    await addSnap("X", base, 2, 10);
    await addSnap("T", base + 1000 * MIN, 2, 10);
    expect((await detail("T")).similar).toBeNull();
  });
});

const PIN = 1_800_050_000_000; // a few hours into a Pacific day
async function insAcct(t: number, win: number, f: number | null, nf: number | null) {
  for (const [label, v] of [["FOLLOWER", f], ["NON_FOLLOWER", nf]] as const) {
    await db
      .prepare("INSERT INTO account_snapshot VALUES (1, ?, ?, ?, ?, 'views', ?, ?, '{}')")
      .bind(t, Math.floor(t / MIN), win, t, label, v)
      .run();
  }
}

describe("account overview", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(PIN);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const overview = async () => (await (await get("/api/account/overview")).json()) as AccountOverview;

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
    const win = pacificMidnight(now);
    await insAcct(now - MIN, win, 5, 7);
    const o = await overview();
    expect(o.username).toBe("creator");
    expect(Object.keys(o)).not.toContain("followers");
    expect(o.latestFollowers).toBe(110);
    expect(o.mediaCount).toBe(9);
    expect(o.recentViews).toEqual({ follower: 5, nonFollower: 7, windowSince: win, asOf: now - MIN });
  });

  it("asOf is the first observation of the newest values", async () => {
    await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1,'u','creator',0)").run();
    const win = pacificMidnight(PIN);
    await insAcct(PIN - 30 * MIN, win, 4, 6);
    await insAcct(PIN - 20 * MIN, win, 5, 7);
    await insAcct(PIN - 10 * MIN, win, 5, 7); // unchanged
    await insAcct(PIN - MIN, win, 5, 7); // unchanged
    expect((await overview()).recentViews).toEqual({ follower: 5, nonFollower: 7, windowSince: win, asOf: PIN - 20 * MIN });
  });

  it("is null when the current window only has NULL snapshots", async () => {
    await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1,'u','creator',0)").run();
    const win = pacificMidnight(PIN);
    await insAcct(PIN - MIN, win, null, null);
    expect((await overview()).recentViews).toBeNull();
  });

  it("does not return the previous window's values", async () => {
    await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1,'u','creator',0)").run();
    const win = pacificMidnight(PIN);
    const prevWin = pacificMidnight(win - 1);
    await insAcct(win - 30 * MIN, prevWin, 50, 70);
    await insAcct(PIN - MIN, win, null, null);
    expect((await overview()).recentViews).toBeNull();
  });

  it("empty account", async () => {
    const o = (await (await get("/api/account/overview")).json()) as AccountOverview;
    expect(o).toEqual({ username: null, latestFollowers: null, mediaCount: null, recentViews: null });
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

  describe("during a pause", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("makes no Instagram call and returns the pause message", async () => {
      const message = "Error validating access token Instagram calls are paused until 2099-01-01 00:00 UTC.";
      await db
        .prepare(
          "INSERT INTO account (id, ig_user_id, username, created_at, last_tick_at, last_error, token_env_hash, backoff_step, backoff_until) VALUES (1, 'u', 'u', 0, ?, ?, ?, 1, ?)",
        )
        .bind(Date.now() - 60_000, message, await tokenHash("TOK\n"), Date.now() + 10 * MIN)
        .run();
      const fetchSpy = vi.fn(async () => new Response("{}"));
      vi.stubGlobal("fetch", fetchSpy);
      const res = await post({ ...prodEnv, IG_ACCESS_TOKEN: "TOK" });
      const body = (await res.json()) as RefreshResponse;
      expect(body).toMatchObject({ ok: true, skipped: false, newMedia: [], error: message });
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  it("refresh requires auth", async () => {
    const locked: Env = { ...(baseEnv as Env), DEMO_MODE: undefined, ALLOW_UNAUTHENTICATED: undefined, CF_ACCESS_AUD: undefined };
    expect((await post(locked)).status).toBe(503);
  });
});

describe("post detail comments", () => {
  const detail = async (id: string) => (await (await get(`/api/posts/${id}`)).json()) as PostDetail;
  const addComment = (mid: string, cid: string, likes: number, at: number) =>
    db
      .prepare("INSERT INTO media_comment (media_id, comment_id, username, text, like_count, commented_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(mid, cid, cid === "c1" ? null : "user_" + cid, "text " + cid, likes, at)
      .run();

  it("returns the top three by likes then recency", async () => {
    await addPost("p", Date.now() - 10 * MIN);
    await addComment("p", "c1", 1, 1000);
    await addComment("p", "c2", 9, 2000);
    await addComment("p", "c3", 9, 3000);
    await addComment("p", "c4", 4, 4000);
    await db.prepare("UPDATE media SET comments_fetched_at = 777 WHERE id = 'p'").run();
    const d = await detail("p");
    expect(d.comments.items.map((c) => [c.text, c.likeCount, c.at])).toEqual([
      ["text c3", 9, 3000],
      ["text c2", 9, 2000],
      ["text c4", 4, 4000],
    ]);
    expect(d.comments.items[0]!.username).toBe("user_c3");
    expect(d.comments.fetchedAt).toBe(777);
    expect(d.comments.error).toBeNull();
  });

  it("returns a comment without a username as null", async () => {
    await addPost("p", Date.now() - 10 * MIN);
    await addComment("p", "c1", 20, 1000);
    await addComment("p", "c2", 1, 2000);
    const d = await detail("p");
    expect(d.comments.items[0]).toMatchObject({ text: "text c1", username: null });
    expect(d.comments.items[1]!.username).toBe("user_c2");
  });

  it("exposes the stored error kind", async () => {
    await addPost("p", Date.now() - 10 * MIN);
    await db.prepare("UPDATE media SET comments_error = 'permission' WHERE id = 'p'").run();
    expect((await detail("p")).comments.error).toBe("permission");
  });

  it("is empty for a post never fetched", async () => {
    await addPost("p", Date.now() - 10 * MIN);
    expect((await detail("p")).comments).toEqual({ items: [], error: null, fetchedAt: null });
  });
});

describe("post detail Meta updates", () => {
  const P = pacificMidnight(PIN) + 5 * 60 * MIN;
  const win = pacificMidnight(P);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(P + 105 * MIN);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function seed() {
    await addPost("U", P);
    for (const [age, v] of [[54, 10], [55, 20], [56, 30]] as const) await addSnap("U", P, age, v);
    await insAcct(P + 10 * MIN, win, 100, 100);
    await insAcct(P + 40 * MIN, win, 110, 110);
    await insAcct(P + 70 * MIN, win, 120, 150); // lands after minute 59, covers [P+40, P+70)
    await insAcct(P + 100 * MIN, win, 130, 160); // covers [P+70, P+100): outside minutes 0-59
  }
  const detail = async () => (await (await get("/api/posts/U")).json()) as PostDetail;

  it("reads snapshots up to 120 minutes after the post, so a late batch makes minute 55 measured", async () => {
    await seed();
    const d = await detail();
    expect(d.minute[55]).toMatchObject({ split: "measured", splitUpdateAt: P + 70 * MIN });
    expect(d.minute[55]!.estNonFollower).toBeCloseTo(8, 5); // dViews 10 * share 0.8
  });

  it("returns the updates that overlap minutes 0-59, oldest first, with raw deltas and shares", async () => {
    await seed();
    const d = await detail();
    expect(d.metaUpdates).toEqual([
      { t: P + 40 * MIN, from: P + 10 * MIN, follower: 10, nonFollower: 10, share: 0.5 },
      { t: P + 70 * MIN, from: P + 40 * MIN, follower: 10, nonFollower: 40, share: 0.8 },
    ]);
  });
});

describe("post detail first-hour split (regression)", () => {
  const P = pacificMidnight(PIN) + 5 * 60 * MIN;
  const win = pacificMidnight(P);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(P + 7 * 60 * MIN);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("pins minute, metaUpdates and traction with account rows out to +6 h", async () => {
    await addPost("R", P);
    for (let a = 0; a <= 60; a++) await addSnap("R", P, a, 100 + a * 10);
    for (let a = 120; a <= 360; a += 60) await addSnap("R", P, a, 700 + a * 2);
    // account views every 5 min from -120 min to +6 h; cumulative within the Pacific day
    let k = 0;
    for (let a = -120; a <= 360; a += 5, k++) await insAcct(P + a * MIN, win, 100 + k * 7, 200 + k * 11 + (k % 3));
    const res = await get("/api/posts/R");
    expect(res.status).toBe(200);
    const d = (await res.json()) as PostDetail;
    expect(d.minute).toHaveLength(60);
    expect(d.minute).toMatchSnapshot("minute");
    expect(d.metaUpdates).toMatchSnapshot("metaUpdates");
    expect(d.traction).toMatchSnapshot("traction");
    expect(d.laterSplit.length).toBeGreaterThan(0);
    expect(d.laterSplit[0].toT).toBe(P + 60 * MIN);
    expect(d.laterSplit[d.laterSplit.length - 1].toT).toBe(P + 360 * MIN);
  });
});

describe("PUT /api/posts/:id/length", () => {
  const ORIGIN = "http://localhost";
  const put = (id: string, body: unknown, headers: Record<string, string> = { Origin: ORIGIN, "Content-Type": "application/json" }) =>
    app.request(`${ORIGIN}/api/posts/${id}/length`, { method: "PUT", headers, body: typeof body === "string" ? body : JSON.stringify(body) }, demoEnv);
  const row = (id: string) => db.prepare("SELECT length_ms, length_source, length_attempts, length_tried_at FROM media WHERE id = ?").bind(id).first<any>();

  it("saves a manual length in ms and marks the source", async () => {
    await addPost("P", 1000);
    const res = await put("P", { seconds: 14.2 });
    expect(res.status).toBe(204);
    expect(await row("P")).toMatchObject({ length_ms: 14200, length_source: "manual" });
  });
  it("null clears the length and source, nothing else", async () => {
    await addPost("P", 1000);
    await db.prepare("UPDATE media SET length_ms = 5000, length_source = 'manual', length_attempts = 2, length_tried_at = 77 WHERE id = 'P'").run();
    expect((await put("P", { seconds: null })).status).toBe(204);
    expect(await row("P")).toEqual({ length_ms: null, length_source: null, length_attempts: 2, length_tried_at: 77 });
  });
  it.each([["abc"], [0], [0.5], [901], [-3], ["12"], [true], [[10]], [{}]])("rejects seconds %s with 400", async (v) => {
    await addPost("P", 1000);
    expect((await put("P", { seconds: v })).status).toBe(400);
    expect((await row("P")).length_ms).toBeNull();
  });
  it("accepts the 1 and 900 bounds", async () => {
    await addPost("P", 1000);
    expect((await put("P", { seconds: 1 })).status).toBe(204);
    expect((await put("P", { seconds: 900 })).status).toBe(204);
    expect((await row("P")).length_ms).toBe(900_000);
  });
  it("rejects a missing, malformed or seconds-less body with 400", async () => {
    await addPost("P", 1000);
    expect((await put("P", "")).status).toBe(400);
    expect((await put("P", "{nope")).status).toBe(400);
    expect((await put("P", {})).status).toBe(400);
    expect((await put("P", [])).status).toBe(400);
  });
  it("404 for an unknown post", async () => {
    expect((await put("nope", { seconds: 10 })).status).toBe(404);
  });
  it("rejects a post that is not a Reel", async () => {
    await addPost("F", 1000);
    await db.prepare("UPDATE media SET media_product_type = 'FEED' WHERE id = 'F'").run();
    expect((await put("F", { seconds: 10 })).status).toBe(409);
    expect((await row("F")).length_ms).toBeNull();
  });
  it("403 when Origin is missing or foreign", async () => {
    await addPost("P", 1000);
    expect((await put("P", { seconds: 10 }, { "Content-Type": "application/json" })).status).toBe(403);
    expect((await put("P", { seconds: 10 }, { Origin: "https://evil.example", "Content-Type": "application/json" })).status).toBe(403);
    expect((await put("P", { seconds: 10 }, { Origin: "null", "Content-Type": "application/json" })).status).toBe(403);
    expect((await row("P")).length_ms).toBeNull();
  });
  it("415 when the content type is not JSON", async () => {
    await addPost("P", 1000);
    expect((await put("P", '{"seconds":10}', { Origin: ORIGIN, "Content-Type": "text/plain" })).status).toBe(415);
    expect((await put("P", '{"seconds":10}', { Origin: ORIGIN })).status).toBe(415);
    expect((await row("P")).length_ms).toBeNull();
  });
  it("accepts application/json with a charset", async () => {
    await addPost("P", 1000);
    expect((await put("P", { seconds: 10 }, { Origin: ORIGIN, "Content-Type": "application/json; charset=utf-8" })).status).toBe(204);
  });
  it("503 when Access isn't configured", async () => {
    await addPost("P", 1000);
    const res = await app.request(`${ORIGIN}/api/posts/P/length`, { method: "PUT", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: '{"seconds":10}' }, { ...(baseEnv as Env), DEMO_MODE: undefined, ALLOW_UNAUTHENTICATED: undefined });
    expect(res.status).toBe(503);
    expect((await row("P")).length_ms).toBeNull();
  });
  it("401 with Access configured but no JWT header", async () => {
    await addPost("P", 1000);
    const res = await app.request(`${ORIGIN}/api/posts/P/length`, { method: "PUT", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: '{"seconds":10}' }, { ...(baseEnv as Env), DEMO_MODE: undefined, ALLOW_UNAUTHENTICATED: undefined, CF_ACCESS_AUD: "aud", CF_ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com" });
    expect(res.status).toBe(401);
    expect((await row("P")).length_ms).toBeNull();
  });
  it("rejects a raw 1e999 (parses to Infinity) with 400", async () => {
    await addPost("P", 1000);
    expect((await put("P", '{"seconds":1e999}')).status).toBe(400);
    expect((await row("P")).length_ms).toBeNull();
  });
  it("rounds 14.2004 to 14200 ms", async () => {
    await addPost("P", 1000);
    expect((await put("P", { seconds: 14.2004 })).status).toBe(204);
    expect((await row("P")).length_ms).toBe(14200);
  });
  it("shows up in the post detail as lengthSource", async () => {
    await addPost("P", 1000);
    await put("P", { seconds: 12 });
    const d = (await (await get("/api/posts/P")).json()) as PostDetail;
    expect(d.insight).toMatchObject({ lengthMs: 12000, lengthSource: "manual" });
  });
});

describe("post detail insight", () => {
  const H = 3_600_000;
  const win0 = pacificMidnight(PIN);
  const NOW = win0 + 4.5 * H; // 30 min after the last account capture
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const detail = async (id: string) => (await (await get(`/api/posts/${id}`)).json()) as PostDetail;
  const setSnap = (id: string, ageMin: number, cols: Record<string, number | null>) => {
    const keys = Object.keys(cols);
    return db
      .prepare(`UPDATE media_snapshot SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE media_id = ? AND minutes_since_post = ?`)
      .bind(...keys.map((k) => cols[k]), id, ageMin)
      .run();
  };
  const profileRow = (t: number, v: number | null) =>
    db.prepare("INSERT INTO account_snapshot VALUES (1, ?, ?, ?, ?, 'profile_views', '', ?, '{}')").bind(t, Math.floor(t / MIN), win0, t, v).run();
  const followerHour = (hour: number, followers: number) =>
    db.prepare("INSERT INTO follower_hour (account_id, hour, followers, source) VALUES (1, ?, ?, 'recorded')").bind(hour, followers).run();

  async function seedPost() {
    const posted = win0 + H;
    await addPost("P", posted);
    for (const [age, v] of [[0, 0], [60, 100], [120, 300], [180, 400]] as const) await addSnap("P", posted, age, v);
    await setSnap("P", 180, { skip_rate: 0.25, avg_watch_ms: 4000, reposts: 3, shares: 7, total_interactions: 40 });
    await db.prepare("UPDATE media SET length_ms = 15000 WHERE id = 'P'").run();
    for (const [h, f, nf] of [[2, 100, 300], [3, 200, 600], [4, 300, 900]] as const) await insAcct(win0 + h * H, win0, f, nf);
    return posted;
  }

  it("has the real columns", async () => {
    await seedPost();
    const { insight } = await detail("P");
    expect(insight).toMatchObject({
      isReel: true, skipRate: 0.25, avgWatchMs: 4000, lengthMs: 15000, views: 400, reach: 400, shares: 7, reposts: 3, totalInteractions: 40,
    });
  });

  it("profileVisits is null when there are no profile_views rows", async () => {
    await seedPost();
    expect((await detail("P")).insight.profileVisits).toBeNull();
  });

  it("works out profile visits from the account's slices, and marks it so far under 2 days", async () => {
    await seedPost();
    for (const [h, v] of [[2, 40], [3, 80], [4, 120]] as const) await profileRow(win0 + h * H, v);
    const p = (await detail("P")).insight.profileVisits;
    expect(p?.soFar).toBe(true);
    expect(p?.partial).toBe(false);
    expect(p?.value).toBeCloseTo(40, 5);
  });

  it("skips a NULL profile_views row instead of calling the estimate partial", async () => {
    await seedPost();
    await profileRow(win0 + 2 * H, 40);
    await profileRow(win0 + 3 * H, null);
    await profileRow(win0 + 4 * H, 120);
    const p = (await detail("P")).insight.profileVisits;
    expect(p?.partial).toBe(false);
    expect(p?.value).toBeGreaterThan(0);
  });

  it("works out new followers from follower_hour, so far under 2880 min; null without account views", async () => {
    await seedPost();
    for (const [h, f] of [[1, 1000], [2, 1010], [3, 1030], [4, 1040]] as const) await followerHour(win0 + h * H, f);
    const n = (await detail("P")).insight.newFollowers;
    expect(n?.soFar).toBe(true);
    expect(n?.partial).toBe(false);
    // follower change 10/20/10 per hour; post non-follower views 75/150/75 (account share 0.75) of the account's 150/300/300: 5 + 10 + 2.5.
    expect(n?.value).toBeCloseTo(17.5, 5);
    await db.prepare("DELETE FROM account_snapshot").run();
    expect((await detail("P")).insight.newFollowers).toBeNull();
  });

  it("new followers are null without follower data", async () => {
    await seedPost();
    expect((await detail("P")).insight.newFollowers).toBeNull();
  });

  describe("usual", () => {
    const baseT = win0 - 5 * 86_400_000;
    async function earlier(id: string, n: number, skip: number | null, product = "REELS") {
      const posted = baseT + n * 1000 * MIN;
      await addPost(id, posted);
      await db.prepare("UPDATE media SET media_product_type = ? WHERE id = ?").bind(product, id).run();
      await addSnap(id, posted, 180, 100 * n);
      await setSnap(id, 180, { skip_rate: skip, avg_watch_ms: skip === null ? null : 1000 * n, reach: 100, shares: n, total_interactions: 10 * n });
    }

    it("hook is the median of 1 - skip rate over earlier reels, needing 3", async () => {
      await seedPost();
      await earlier("E1", 1, 0.2);
      await earlier("E2", 2, 0.4);
      expect((await detail("P")).insight.usual.hook).toBeNull();
      await earlier("E3", 3, 0.6);
      await earlier("F1", 4, 0.9, "FEED"); // not a reel: ignored for hook and watch
      const u = (await detail("P")).insight.usual;
      expect(u.hook).toBeCloseTo(0.6, 5);
      expect(u.watch).toBe(2000);
    });

    it("watchShare needs 1 earlier reel with a length; snapshot value wins over the fetched one", async () => {
      await seedPost();
      await earlier("W1", 1, 0.2); // avg 1000
      expect((await detail("P")).insight.usual.watchShare).toBeNull();
      await db.prepare("UPDATE media SET length_ms = 10000, backfill_avg_watch_ms = 9000 WHERE id = 'W1'").run();
      const u = (await detail("P")).insight.usual;
      expect(u.watchShare).toBeCloseTo(0.1, 5);
      expect(u.watch).toBeNull();
    });
    it("watchShare uses the fetched value where the snapshot has none", async () => {
      await seedPost();
      await earlier("W2", 2, null);
      await db.prepare("UPDATE media SET length_ms = 10000, backfill_avg_watch_ms = 3000 WHERE id = 'W2'").run();
      expect((await detail("P")).insight.usual.watchShare).toBeCloseTo(0.3, 5);
    });

    it("earlier finished reels with only fetched values count toward the usual", async () => {
      await seedPost();
      for (const [n, skip, avg] of [[1, 0.2, 1000], [2, 0.4, 2000], [3, 0.6, 3000]] as const) {
        await earlier(`B${n}`, n, null); // has snapshots but no watch values in them
        await db.prepare("UPDATE media SET status = 'complete', backfill_skip_rate = ?, backfill_avg_watch_ms = ?, backfill_at = 1 WHERE id = ?").bind(skip, avg, `B${n}`).run();
      }
      const u = (await detail("P")).insight.usual;
      expect(u.hook).toBeCloseTo(0.6, 5);
      expect(u.watch).toBe(2000);
    });

    it("an earlier reel with no snapshot in the comparison window still counts through its fetched values", async () => {
      await seedPost();
      for (const [n, skip, avg] of [[1, 0.2, 1000], [2, 0.4, 2000], [3, 0.6, 3000]] as const) {
        const posted = baseT + n * 1000 * MIN;
        await addPost(`N${n}`, posted, "complete");
        await addSnap(`N${n}`, posted, 5000, 100); // only a snapshot far past the window
        await db.prepare("UPDATE media SET backfill_skip_rate = ?, backfill_avg_watch_ms = ?, backfill_at = 1 WHERE id = ?").bind(skip, avg, `N${n}`).run();
      }
      const u = (await detail("P")).insight.usual;
      expect(u.hook).toBeCloseTo(0.6, 5);
      expect(u.watch).toBe(2000);
    });

    it("a snapshot value beats the fetched one for an earlier reel", async () => {
      await seedPost();
      await earlier("E1", 1, 0.2);
      await earlier("E2", 2, 0.4);
      await earlier("E3", 3, 0.6);
      await db.prepare("UPDATE media SET backfill_skip_rate = 0.99, backfill_avg_watch_ms = 99999 WHERE id = 'E3'").run();
      expect((await detail("P")).insight.usual.hook).toBeCloseTo(0.6, 5);
    });

    it("guard: an earlier non-reel with no snapshot in the window leaves the shares and interactions usual unchanged", async () => {
      await seedPost();
      await earlier("E1", 1, 0.2);
      await earlier("E2", 2, 0.4);
      await earlier("E3", 3, 0.6);
      const before = (await detail("P")).insight.usual;
      const posted = baseT + 4 * 1000 * MIN;
      await addPost("F1", posted, "complete");
      await db.prepare("UPDATE media SET media_product_type = 'FEED' WHERE id = 'F1'").run();
      await addSnap("F1", posted, 5000, 100); // only far past the comparison window
      const after = (await detail("P")).insight.usual;
      expect(after.sharesPerReach).toBe(before.sharesPerReach);
      expect(after.interactionsPerReach).toBe(before.interactionsPerReach);
      expect(after).toEqual(before);
    });

    it("uses only posts that have the value", async () => {
      await seedPost();
      await earlier("E1", 1, 0.2);
      await earlier("E2", 2, null);
      await earlier("E3", 3, 0.4);
      const u = (await detail("P")).insight.usual;
      expect(u.hook).toBeNull();
      expect(u.sharesPerReach).toBeCloseTo(0.02, 5); // median of 1/100, 2/100, 3/100
      expect(u.interactionsPerReach).toBeCloseTo(0.2, 5);
      expect(u.viewsPerAccount).toBeGreaterThan(0);
    });
  });
  describe("watch source", () => {
    it("a finished reel with no readings and a fetch still to come is notCollected", async () => {
      const posted = await seedPost();
      await db.prepare("UPDATE media SET status = 'complete' WHERE id = 'P'").run();
      await db.prepare("UPDATE media_snapshot SET skip_rate = NULL, avg_watch_ms = NULL WHERE media_id = 'P'").run();
      expect(posted).toBeGreaterThan(0);
      expect((await detail("P")).insight).toMatchObject({ skipRate: null, avgWatchMs: null, watchSource: "notCollected" });
    });
    it("after 3 empty tries it is notShared", async () => {
      await seedPost();
      await db.prepare("UPDATE media SET status = 'complete', backfill_attempts = 3 WHERE id = 'P'").run();
      await db.prepare("UPDATE media_snapshot SET skip_rate = NULL, avg_watch_ms = NULL WHERE media_id = 'P'").run();
      expect((await detail("P")).insight.watchSource).toBe("notShared");
    });
    it("fetched values are used and dated", async () => {
      await seedPost();
      await db.prepare("UPDATE media SET status = 'complete', backfill_skip_rate = 0.3, backfill_avg_watch_ms = 7000, backfill_at = 123, backfill_attempts = 1 WHERE id = 'P'").run();
      await db.prepare("UPDATE media_snapshot SET skip_rate = NULL, avg_watch_ms = NULL WHERE media_id = 'P'").run();
      expect((await detail("P")).insight).toMatchObject({ skipRate: 0.3, avgWatchMs: 7000, watchSource: "backfill", backfillAt: 123 });
    });
    it("a tracking reel with no readings stays tracked", async () => {
      await seedPost();
      await db.prepare("UPDATE media_snapshot SET skip_rate = NULL, avg_watch_ms = NULL WHERE media_id = 'P'").run();
      expect((await detail("P")).insight.watchSource).toBe("tracked");
    });
  });
});
