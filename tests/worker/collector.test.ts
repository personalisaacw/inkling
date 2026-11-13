import { env as baseEnv } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { runTick } from "../../src/worker/collector";
import type { Env } from "../../src/worker/env";
import { IgError, type InstagramClient } from "../../src/worker/ig/client";
import { FakeInstagramClient } from "../../src/worker/ig/fake";

const MIN = 60_000;
const NOW = 1_800_000_000_000;
const db = baseEnv.DB;
const env: Env = { ...(baseEnv as Env), DEMO_MODE: "true" };

const count = async (sql: string, ...b: unknown[]) =>
  (await db.prepare(sql).bind(...b).first<{ n: number }>())!.n;

async function demoPost(id: string, postedAt: number) {
  await db
    .prepare("INSERT INTO demo_media (id, posted_at, seed, media_product_type, caption) VALUES (?, ?, 7, 'REELS', 'x')")
    .bind(id, postedAt)
    .run();
}

async function trackedPost(id: string, postedAt: number, lastCapture: number | null) {
  await demoPost(id, postedAt);
  await db
    .prepare("INSERT OR IGNORE INTO account (id, ig_user_id, username, created_at) VALUES (1, 'demo-ig-user', 'demo_creator', 0)")
    .run();
  await db
    .prepare(
      "INSERT INTO media (id, account_id, posted_at, detected_at, status) VALUES (?, 1, ?, ?, 'tracking')",
    )
    .bind(id, postedAt, postedAt)
    .run();
  if (lastCapture !== null) {
    await db
      .prepare(
        "INSERT INTO media_snapshot (media_id, captured_at, capture_minute, minutes_since_post, raw) VALUES (?, ?, ?, 0, '{}')",
      )
      .bind(id, lastCapture, Math.floor(lastCapture / MIN))
      .run();
  }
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

describe("runTick", () => {
  it("detects new post", async () => {
    await demoPost("m1", NOW - 2 * MIN);
    const r = await runTick(env, NOW);
    expect(r.newMedia).toEqual(["m1"]);
    expect(r.error).toBeNull();
    const m = await db.prepare("SELECT * FROM media WHERE id='m1'").first<any>();
    expect(m.status).toBe("tracking");
    expect(m.posted_at).toBe(NOW - 2 * MIN);
    expect(m.detected_at).toBe(NOW);
    expect(await count("SELECT COUNT(*) n FROM media_snapshot WHERE media_id='m1'")).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM account_snapshot")).toBe(2);
    expect(await count("SELECT COUNT(*) n FROM account_profile_snapshot")).toBe(1);
    expect((await db.prepare("SELECT last_tick_at FROM account").first<any>()).last_tick_at).toBe(NOW);
  });

  it("double tick is idempotent", async () => {
    await demoPost("m1", NOW - 2 * MIN);
    await runTick(env, NOW);
    await runTick(env, NOW);
    expect(await count("SELECT COUNT(*) n FROM media_snapshot")).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM account_snapshot")).toBe(2);
    expect(await count("SELECT COUNT(*) n FROM account_profile_snapshot")).toBe(1);
  });

  it("respects schedule", async () => {
    await trackedPost("m1", NOW - 90 * MIN, NOW - 3 * MIN);
    let r = await runTick(env, NOW);
    expect(r.mediaCaptured).toEqual([]);
    await db.prepare("DELETE FROM media_snapshot").run();
    await db
      .prepare("INSERT INTO media_snapshot (media_id, captured_at, capture_minute, minutes_since_post, raw) VALUES ('m1', ?, ?, 0, '{}')")
      .bind(NOW - 5 * MIN, Math.floor((NOW - 5 * MIN) / MIN))
      .run();
    r = await runTick(env, NOW);
    expect(r.mediaCaptured).toEqual(["m1"]);
  });

  it("completes at 60h", async () => {
    await trackedPost("old", NOW - 3601 * MIN, NOW - 10 * MIN);
    const r = await runTick(env, NOW);
    expect(r.mediaCaptured).toEqual(["old"]);
    expect((await db.prepare("SELECT status FROM media WHERE id='old'").first<any>()).status).toBe("complete");
    // no longer tracked: a later tick does not capture it again
    const r2 = await runTick(env, NOW + 5 * MIN);
    expect(r2.mediaCaptured).toEqual([]);
  });

  it("records gap", async () => {
    await trackedPost("m1", NOW - 10 * MIN, NOW - 3 * MIN);
    await runTick(env, NOW);
    const g = await db.prepare("SELECT * FROM capture_gap").all<any>();
    expect(g.results).toEqual([{ media_id: "m1", expected_at: NOW - 2 * MIN, reason: "missed_poll" }]);
  });

  it("token error surfaces in health", async () => {
    await db
      .prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, 'u', 'u', 0)")
      .run();
    const bad = {
      me: async () => {
        throw new IgError("token", "Error validating access token", 190);
      },
      recentMedia: async () => {
        throw new IgError("token", "Error validating access token", 190);
      },
    } as unknown as InstagramClient;
    const r = await runTick(env, NOW, bad);
    expect(r.error).toContain("Error validating access token");
    const a = await db.prepare("SELECT last_error, last_tick_at FROM account").first<any>();
    expect(a.last_error).toContain("Error validating access token");
    expect(a.last_tick_at).toBe(NOW);
  });

  it("aborts with stored error when getAccessToken fails", async () => {
    await db
      .prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, 'u', 'u', 0)")
      .run();
    const r = await runTick({ ...(baseEnv as Env), DEMO_MODE: "false", IG_ACCESS_TOKEN: undefined }, NOW);
    expect(r.error).toContain("No Instagram access token");
    expect((await db.prepare("SELECT last_error FROM account").first<any>()).last_error).toContain("No Instagram");
  });

  it("recentMedia failure is recorded but captures still run", async () => {
    await trackedPost("m1", NOW - 10 * MIN, null);
    const fake = new FakeInstagramClient(db, () => NOW);
    const client = Object.create(fake) as InstagramClient;
    client.recentMedia = async () => {
      throw new IgError("other", "Unparseable media timestamp: nope");
    };
    const r = await runTick(env, NOW, client);
    expect(r.error).toContain("Unparseable");
    expect(r.mediaCaptured).toEqual(["m1"]);
    expect(r.accountCaptured).toBe(true);
  });

  it("media failure records a gap and continues with others", async () => {
    await trackedPost("bad", NOW - 10 * MIN, null);
    await trackedPost("good", NOW - 11 * MIN, null);
    const fake = new FakeInstagramClient(db, () => NOW);
    const client = Object.create(fake) as InstagramClient;
    client.mediaInsights = async (id, type) => {
      if (id === "bad") throw new IgError("permission", "nope", 10);
      return fake.mediaInsights(id, type);
    };
    const r = await runTick(env, NOW, client);
    expect(r.mediaCaptured).toEqual(["good"]);
    const g = await db.prepare("SELECT media_id, reason FROM capture_gap").all<any>();
    expect(g.results).toEqual([{ media_id: "bad", reason: "error:permission" }]);
  });

  it("rate limit guard", async () => {
    await trackedPost("hot", NOW - 10 * MIN, NOW - 2 * MIN);
    await trackedPost("warm", NOW - 120 * MIN, NOW - 10 * MIN);
    const fake = new FakeInstagramClient(db, () => NOW);
    const client = Object.create(fake) as InstagramClient;
    client.recentMedia = async (n) => ({ ...(await fake.recentMedia(n)), usagePct: 80 });
    const r = await runTick(env, NOW, client);
    expect(r.mediaCaptured).toEqual(["hot"]);
    expect(r.skippedForRateLimit).toBeGreaterThan(0);
    expect(r.accountCaptured).toBe(false);
  });
});
