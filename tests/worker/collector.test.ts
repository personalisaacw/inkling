import { env as baseEnv } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { runTick } from "../../src/worker/collector";
import { ensureAccountRow, recordGap } from "../../src/worker/db";
import type { Env } from "../../src/worker/env";
import { IgError, type IgComment, type InstagramClient } from "../../src/worker/ig/client";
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
    "media_comment",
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

  describe("failing posts", () => {
    function failing(kind: "other" | "not_found" = "other") {
      const fake = new FakeInstagramClient(db, () => NOW);
      const client = Object.create(fake) as InstagramClient;
      const calls: string[] = [];
      client.mediaInsights = async (id) => {
        calls.push(id);
        throw new IgError(kind, "boom", kind === "not_found" ? 100 : 1);
      };
      return { client, calls };
    }
    const status = async (id: string) =>
      (await db.prepare("SELECT status FROM media WHERE id = ?").bind(id).first<any>()).status;

    it("a persistently failing post at age 30h is attempted at most once per 60 min", async () => {
      await trackedPost("m1", NOW - 30 * 60 * MIN, NOW - 61 * MIN);
      const { client, calls } = failing();
      for (let i = 0; i < 60; i++) await runTick(env, NOW + i * MIN, client);
      expect(calls).toHaveLength(1);
      await runTick(env, NOW + 60 * MIN, client);
      expect(calls).toHaveLength(2);
    });

    it("a failing post inside the first hour still retries every minute", async () => {
      await trackedPost("m1", NOW - 10 * MIN, null);
      const { client, calls } = failing();
      for (let i = 0; i < 5; i++) await runTick(env, NOW + i * MIN, client);
      expect(calls).toHaveLength(5);
    });

    it("completes after 3 failed final attempts", async () => {
      await trackedPost("m1", NOW - 3700 * MIN, NOW - 3000 * MIN);
      for (const ago of [95, 65]) {
        await db
          .prepare("INSERT INTO capture_gap (media_id, expected_at, reason) VALUES ('m1', ?, 'error:other')")
          .bind(NOW - ago * MIN)
          .run();
      }
      const { client, calls } = failing();
      await runTick(env, NOW, client);
      expect(calls).toHaveLength(1);
      expect(await status("m1")).toBe("complete");
    });

    it("keeps trying a final that has failed fewer than 3 times", async () => {
      await trackedPost("m1", NOW - 3610 * MIN, NOW - 3000 * MIN);
      const { client } = failing();
      await runTick(env, NOW, client);
      expect(await status("m1")).toBe("tracking");
    });

    it("completes a failing final once age exceeds 3600 + 120 min", async () => {
      await trackedPost("m1", NOW - 3730 * MIN, NOW - 3000 * MIN);
      const { client } = failing();
      await runTick(env, NOW, client);
      expect(await status("m1")).toBe("complete");
    });

    it("not_found completes immediately and records error:not_found", async () => {
      await trackedPost("m1", NOW - 10 * MIN, null);
      const { client } = failing("not_found");
      await runTick(env, NOW, client);
      expect(await status("m1")).toBe("complete");
      const g = await db.prepare("SELECT reason FROM capture_gap WHERE media_id='m1'").all<any>();
      expect(g.results).toEqual([{ reason: "error:not_found" }]);
    });
  });

  it("scrubs access_token from stored last_error and gap reasons", async () => {
    await trackedPost("m1", NOW - 10 * MIN, null);
    const fake = new FakeInstagramClient(db, () => NOW);
    const client = Object.create(fake) as InstagramClient;
    client.mediaInsights = async () => {
      throw new Error("fetch failed https://graph.facebook.com/v27.0/m1/insights?metric=views&access_token=SECRETTOK");
    };
    client.recentMedia = async () => {
      throw new Error("boom access_token=SECRETTOK");
    };
    await runTick(env, NOW, client);
    const a = await db.prepare("SELECT last_error FROM account").first<any>();
    expect(a.last_error).not.toContain("SECRETTOK");
    expect(a.last_error).toContain("access_token=[redacted]");
    await recordGap(db, "m1", NOW, "error:x access_token=SECRETTOK&y");
    const g = await db.prepare("SELECT reason FROM capture_gap").all<any>();
    expect(JSON.stringify(g.results)).not.toContain("SECRETTOK");
  });
});

describe("comments collection", () => {
  const cmt = (id: string, text: string): IgComment => ({ id, text, username: "u", likeCount: 1, timestamp: NOW - MIN });
  function stub(impl: (id: string) => Promise<IgComment[]>) {
    const fake = new FakeInstagramClient(db, () => NOW);
    const client = Object.create(fake) as InstagramClient;
    const calls: string[] = [];
    client.mediaComments = async (id) => {
      calls.push(id);
      return { data: await impl(id), raw: {}, usagePct: 5 };
    };
    return { client, calls, fake };
  }
  const rows = async () =>
    (await db.prepare("SELECT comment_id FROM media_comment ORDER BY comment_id").all<any>()).results.map((r) => r.comment_id);
  const media = (id: string) => db.prepare("SELECT * FROM media WHERE id = ?").bind(id).first<any>();

  it("fetches, then respects the 5 minute cadence, then replaces rows", async () => {
    await trackedPost("m1", NOW - 10 * MIN, null);
    let list = [cmt("a", "one"), cmt("b", "two")];
    const { client, calls } = stub(async () => list);
    const r = await runTick(env, NOW, client);
    expect(r.commentsFetched).toContain("m1");
    expect(await rows()).toEqual(["a", "b"]);
    expect((await media("m1")).comments_fetched_at).toBe(NOW);
    expect((await media("m1")).comments_error).toBeNull();

    const r2 = await runTick(env, NOW + 2 * MIN, client);
    expect(calls).toHaveLength(1);
    expect(r2.commentsFetched).toEqual([]);

    list = [cmt("c", "three")];
    const r3 = await runTick(env, NOW + 5 * MIN, client);
    expect(calls).toHaveLength(2);
    expect(r3.commentsFetched).toContain("m1");
    expect(await rows()).toEqual(["c"]);
  });

  it("a permission failure is recorded on the post only", async () => {
    await trackedPost("m1", NOW - 10 * MIN, NOW - 2 * MIN);
    const { client } = stub(async () => {
      throw new IgError("permission", "no comments permission", 10);
    });
    const r = await runTick(env, NOW, client);
    expect(r.error).toBeNull();
    expect((await db.prepare("SELECT last_error FROM account").first<any>()).last_error).toBeNull();
    expect(await count("SELECT COUNT(*) n FROM capture_gap WHERE reason LIKE 'error:%'")).toBe(0);
    expect((await media("m1")).comments_error).toBe("permission");
    expect(await count("SELECT COUNT(*) n FROM media_snapshot WHERE captured_at = ?", NOW)).toBe(1);
  });

  it("any other failure is recorded as 'other' and keeps stored comments", async () => {
    await trackedPost("m1", NOW - 10 * MIN, NOW - 2 * MIN);
    let fail = false;
    const { client } = stub(async () => {
      if (fail) throw new Error("boom");
      return [cmt("a", "one")];
    });
    await runTick(env, NOW, client);
    fail = true;
    const r = await runTick(env, NOW + 5 * MIN, client);
    expect(r.error).toBeNull();
    expect((await media("m1")).comments_error).toBe("other");
    expect(await rows()).toEqual(["a"]);
  });

  it("a token error aborts the tick as before", async () => {
    await trackedPost("m1", NOW - 10 * MIN, NOW - 2 * MIN);
    const { client } = stub(async () => {
      throw new IgError("token", "Error validating access token", 190);
    });
    const r = await runTick(env, NOW, client);
    expect(r.error).toContain("Error validating access token");
    expect((await media("m1")).comments_error).toBeNull();
  });

  it("skips comments above the rate-limit threshold", async () => {
    await trackedPost("m1", NOW - 10 * MIN, NOW - 2 * MIN);
    const { client, calls, fake } = stub(async () => []);
    client.recentMedia = async (n) => ({ ...(await fake.recentMedia(n)), usagePct: 80 });
    await runTick(env, NOW, client);
    expect(calls).toEqual([]);
  });

  it("does not fetch comments for a post past 60 hours", async () => {
    await trackedPost("old", NOW - 3700 * MIN, NOW - 10 * MIN);
    const { client, calls } = stub(async () => []);
    await runTick(env, NOW, client);
    expect(calls).toEqual([]);
  });
});

describe("first-run errors", () => {
  const prodEnv: Env = { ...(baseEnv as Env), DEMO_MODE: undefined };
  const failingMe = (err: Error) => {
    const client = Object.create(new FakeInstagramClient(db, () => NOW)) as InstagramClient;
    client.me = async () => {
      throw err;
    };
    return client;
  };
  const accounts = () => db.prepare("SELECT * FROM account").all<any>().then((r) => r.results);

  it("stores a scrubbed token error on a placeholder row when there is no account yet", async () => {
    const r = await runTick(prodEnv, NOW, failingMe(new IgError("token", "bad token access_token=SECRET")));
    expect(r.error).toContain("bad token");
    const rows = await accounts();
    expect(rows).toHaveLength(1);
    expect(rows[0].ig_user_id).toBeNull();
    expect(rows[0].last_error).toContain("bad token");
    expect(rows[0].last_error).toContain("[redacted]");
    expect(rows[0].last_error).not.toContain("SECRET");
    expect(rows[0].last_tick_at).toBe(NOW);

    const { createApp } = await import("../../src/worker/api");
    const res = await createApp().request("/api/health", {}, { ...prodEnv, ALLOW_UNAUTHENTICATED: "true" });
    const body = (await res.json()) as any;
    expect(body.lastError).toBe(rows[0].last_error);
    expect(body.ok).toBe(false);
  });

  it("stores an outage (plain Error) too", async () => {
    await runTick(prodEnv, NOW, failingMe(new Error("fetch failed")));
    const rows = await accounts();
    expect(rows).toHaveLength(1);
    expect(rows[0].last_error).toContain("fetch failed");
  });

  it("the next successful run adopts the same row and clears the error", async () => {
    await runTick(prodEnv, NOW, failingMe(new Error("fetch failed")));
    const first = (await accounts())[0];
    const r = await runTick(prodEnv, NOW + 5 * MIN, new FakeInstagramClient(db, () => NOW + 5 * MIN));
    expect(r.error).toBeNull();
    const rows = await accounts();
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(first.id);
    expect(rows[0].ig_user_id).not.toBeNull();
    expect(rows[0].last_error).toBeNull();
    expect(r.profileCaptured).toBe(true);
  });

  it("ensureAccountRow: concurrent calls on an empty table create one row", async () => {
    const [a, b] = await Promise.all([ensureAccountRow(db, 1), ensureAccountRow(db, 2)]);
    expect(a).toBe(b);
    expect(await count("SELECT COUNT(*) n FROM account")).toBe(1);
  });

  it("ensureAccountRow: returns an existing real account and inserts nothing", async () => {
    await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (7, 'real', 'r', 0)").run();
    expect(await ensureAccountRow(db, 5)).toBe(7);
    expect(await count("SELECT COUNT(*) n FROM account")).toBe(1);
  });

  it("with a placeholder row present, one run calls me() exactly once", async () => {
    await ensureAccountRow(db, NOW - MIN);
    let calls = 0;
    const fake = new FakeInstagramClient(db, () => NOW);
    const client = Object.create(fake) as InstagramClient;
    client.me = async () => {
      calls++;
      return fake.me();
    };
    await runTick(prodEnv, NOW, client);
    expect(calls).toBe(1);
  });
});

describe("back-off", () => {
  const envA: Env = { ...(baseEnv as Env), DEMO_MODE: undefined, IG_ACCESS_TOKEN: "A" };
  const envB: Env = { ...envA, IG_ACCESS_TOKEN: "B" };
  const T = NOW;
  const acct = () => db.prepare("SELECT * FROM account").first<any>();
  const stamp = (t: number) => new Date(t).toISOString().slice(0, 16).replace("T", " ");

  async function knownAccount() {
    await db
      .prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, 'u', 'u', 0)")
      .run();
  }

  /** A client where every call is counted; recentMedia and me fail with `err` while `mode.fail` is true. */
  function counting(err: () => Error) {
    const fake = new FakeInstagramClient(db, () => T);
    const client = Object.create(fake) as InstagramClient;
    const state = { calls: 0, fail: true };
    const wrap = <K extends "me" | "recentMedia">(k: K) => {
      (client as any)[k] = async (...a: any[]) => {
        state.calls++;
        if (state.fail) throw err();
        return (fake as any)[k](...a);
      };
    };
    wrap("me");
    wrap("recentMedia");
    return { client, state };
  }
  const tokenErr = () => new IgError("token", "Error validating access token", 190);

  it("a token error pauses for 5 minutes and paused runs touch nothing", async () => {
    await knownAccount();
    const { client, state } = counting(tokenErr);
    await runTick(envA, T, client);
    let a = await acct();
    expect(a.backoff_step).toBe(1);
    expect(a.backoff_until).toBe(T + 5 * MIN);
    expect(a.last_error).toMatch(/Error validating access token/);
    expect(a.last_error.endsWith(`Instagram calls are paused until ${stamp(T + 5 * MIN)} UTC.`)).toBe(true);
    const calls = state.calls;
    for (const m of [1, 2, 4]) {
      const r = await runTick(envA, T + m * MIN, client);
      expect(r.error).toBe(a.last_error);
      expect(r.mediaCaptured).toEqual([]);
    }
    expect(state.calls).toBe(calls);
    a = await acct();
    expect(a.last_tick_at).toBe(T);
  });

  it("delays grow 5, 30, 60, 60 and a run at the deadline calls the client once", async () => {
    await knownAccount();
    const { client, state } = counting(tokenErr);
    let t = T;
    await runTick(envA, t, client);
    const expected = [
      [1, 5],
      [2, 30],
      [3, 60],
      [4, 60],
    ];
    for (let i = 0; i < expected.length; i++) {
      const [step, mins] = expected[i];
      const a = await acct();
      expect(a.backoff_step).toBe(step);
      expect(a.backoff_until).toBe(t + mins * MIN);
      const before = state.calls;
      t = a.backoff_until;
      await runTick(envA, t, client);
      expect(state.calls - before).toBe(1);
    }
    expect((await acct()).backoff_step).toBe(5);
    expect((await acct()).backoff_until).toBe(t + 60 * MIN);
  });

  it("a changed token ends the pause at once; success clears the back-off", async () => {
    await knownAccount();
    const { client, state } = counting(tokenErr);
    await runTick(envA, T, client);
    expect((await acct()).backoff_step).toBe(1);
    state.fail = false;
    const before = state.calls;
    const r = await runTick(envB, T + MIN, client);
    expect(state.calls).toBeGreaterThan(before);
    expect(r.error).toBeNull();
    const a = await acct();
    expect(a.backoff_step).toBe(0);
    expect(a.backoff_until).toBeNull();
    expect(a.last_error).toBeNull();
  });

  it("a recent-posts failure of kind permission or rate_limit starts back-off", async () => {
    for (const kind of ["permission", "rate_limit"] as const) {
      await db.prepare("DELETE FROM account").run();
      await knownAccount();
      const fake = new FakeInstagramClient(db, () => T);
      const client = Object.create(fake) as InstagramClient;
      client.recentMedia = async () => {
        throw new IgError(kind, "blocked", 10);
      };
      await runTick(envA, T, client);
      const a = await acct();
      expect(a.backoff_step).toBe(1);
      expect(a.last_error).toContain("paused until");
    }
  });

  it("a recent-posts failure of kind other does not start back-off", async () => {
    await knownAccount();
    const fake = new FakeInstagramClient(db, () => T);
    const client = Object.create(fake) as InstagramClient;
    client.recentMedia = async () => {
      throw new IgError("other", "weird", 1);
    };
    const r = await runTick(envA, T, client);
    expect(r.error).toContain("weird");
    const a = await acct();
    expect(a.backoff_step).toBe(0);
    expect(a.backoff_until).toBeNull();
    expect(a.last_error).toBe("weird");
  });

  it("a comments failure of kind permission never starts back-off", async () => {
    await trackedPost("m1", T - 10 * MIN, T - 2 * MIN);
    await db.prepare("UPDATE account SET ig_user_id = 'u', username = 'u' WHERE id = 1").run();
    const fake = new FakeInstagramClient(db, () => T);
    const client = Object.create(fake) as InstagramClient;
    client.recentMedia = async () => ({ data: [], raw: {}, usagePct: 1 });
    client.mediaComments = async () => {
      throw new IgError("permission", "no comments permission", 10);
    };
    await runTick(envA, T, client);
    const a = await acct();
    expect(a.backoff_step).toBe(0);
    expect(a.backoff_until).toBeNull();
    expect(a.last_error).toBeNull();
  });

  it("a first run failing with a plain Error (outage) starts back-off", async () => {
    const { client } = counting(() => new Error("fetch failed"));
    await runTick(envA, T, client);
    const a = await acct();
    expect(a.ig_user_id).toBeNull();
    expect(a.backoff_step).toBe(1);
    expect(a.last_error).toContain("fetch failed");
  });

  it("success resets the count, so a later failure is step 1 again", async () => {
    await knownAccount();
    const { client, state } = counting(tokenErr);
    await runTick(envA, T, client);
    await runTick(envA, T + 5 * MIN, client);
    expect((await acct()).backoff_step).toBe(2);
    state.fail = false;
    await runTick(envA, T + 35 * MIN, client);
    expect((await acct()).backoff_step).toBe(0);
    state.fail = true;
    const t = T + 36 * MIN;
    await runTick(envA, t, client);
    const a = await acct();
    expect(a.backoff_step).toBe(1);
    expect(a.backoff_until).toBe(t + 5 * MIN);
  });

  it("demo mode never backs off", async () => {
    const fake = new FakeInstagramClient(db, () => T);
    const client = Object.create(fake) as InstagramClient;
    let calls = 0;
    client.me = async () => {
      calls++;
      throw tokenErr();
    };
    client.recentMedia = client.me as any;
    await runTick(env, T, client);
    await runTick(env, T + MIN, client);
    expect(calls).toBe(2);
    const a = await acct();
    expect(a?.backoff_step ?? 0).toBe(0);
    expect(a?.backoff_until ?? null).toBeNull();
  });
});
