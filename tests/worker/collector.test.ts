import { env as baseEnv } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { backoffMinutes, pacificMidnight, previousPacificMidnight } from "../../src/shared/schedule";
import { runTick } from "../../src/worker/collector";
import { ensureAccountRow, recordGap, startBackoff } from "../../src/worker/db";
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
    expect(await count("SELECT COUNT(*) n FROM account_snapshot WHERE metric='views'")).toBe(2);
    expect(await count("SELECT COUNT(*) n FROM account_profile_snapshot")).toBe(1);
    expect((await db.prepare("SELECT last_tick_at FROM account").first<any>()).last_tick_at).toBe(NOW);
  });

  it("double tick is idempotent", async () => {
    await demoPost("m1", NOW - 2 * MIN);
    await runTick(env, NOW);
    await runTick(env, NOW);
    expect(await count("SELECT COUNT(*) n FROM media_snapshot")).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM account_snapshot WHERE metric='views'")).toBe(2);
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

  it("completes at 96h", async () => {
    await trackedPost("old", NOW - 5761 * MIN, NOW - 10 * MIN);
    const r = await runTick(env, NOW);
    expect(r.mediaCaptured).toEqual(["old"]);
    expect((await db.prepare("SELECT status FROM media WHERE id='old'").first<any>()).status).toBe("complete");
    // no longer tracked: a later tick does not capture it again
    const r2 = await runTick(env, NOW + 5 * MIN);
    expect(r2.mediaCaptured).toEqual([]);
  });

  it("does not complete a post at 48h: it is still hourly-tracked", async () => {
    await trackedPost("mid", NOW - 2880 * MIN, NOW - 61 * MIN);
    const r = await runTick(env, NOW);
    expect(r.mediaCaptured).toEqual(["mid"]);
    expect((await db.prepare("SELECT status FROM media WHERE id='mid'").first<any>()).status).toBe("tracking");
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
      await trackedPost("m1", NOW - 5880 * MIN, NOW - 2000 * MIN);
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
      await trackedPost("m1", NOW - 5770 * MIN, NOW - 2000 * MIN);
      const { client } = failing();
      await runTick(env, NOW, client);
      expect(await status("m1")).toBe("tracking");
    });

    it("completes a failing final once age exceeds 5760 + 120 min", async () => {
      await trackedPost("m1", NOW - 5890 * MIN, NOW - 2000 * MIN);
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

describe("views breakdown memory", () => {
  const envA: Env = { ...(baseEnv as Env), DEMO_MODE: undefined, IG_ACCESS_TOKEN: "A" };
  const stored = async () => (await db.prepare("SELECT views_breakdown AS v FROM account").first<any>()).v;
  const clientWith = (impl: () => Promise<any>) => {
    const client = Object.create(new FakeInstagramClient(db, () => NOW)) as InstagramClient;
    client.accountViewsByFollowType = impl;
    return client;
  };

  it("a soft account-views failure clears the stored name so the next poll detects again", async () => {
    await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at, views_breakdown) VALUES (1, 'u', 'u', 0, 'follow_type')").run();
    await runTick(
      envA,
      NOW,
      clientWith(async () => {
        throw new IgError("other", "weird", 1);
      }),
    );
    expect(await stored()).toBeNull();
  });

  it("a hard account-views failure keeps the stored name", async () => {
    await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at, views_breakdown) VALUES (1, 'u', 'u', 0, 'follow_type')").run();
    await runTick(
      envA,
      NOW,
      clientWith(async () => {
        throw new IgError("permission", "blocked", 10);
      }),
    );
    expect(await stored()).toBe("follow_type");
  });

  it("a successful call with a name stores it, and a null name stores nothing", async () => {
    await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, 'u', 'u', 0)").run();
    const data = { follower: 1, nonFollower: 2 };
    await runTick(envA, NOW, clientWith(async () => ({ data: { ...data, breakdown: null }, raw: {}, usagePct: 1 })));
    expect(await stored()).toBeNull();
    await runTick(envA, NOW + 180 * MIN, clientWith(async () => ({ data: { ...data, breakdown: "follow_type" }, raw: {}, usagePct: 1 })));
    expect(await stored()).toBe("follow_type");
  });

  it("a stored name survives an empty Meta answer", async () => {
    await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at, views_breakdown) VALUES (1, 'u', 'u', 0, 'follow_type')").run();
    const r = await runTick(
      envA,
      NOW,
      clientWith(async () => ({ data: { follower: null, nonFollower: null, breakdown: null }, raw: {}, usagePct: 1 })),
    );
    expect(r.accountSplitEmpty).toBe(true);
    expect(await stored()).toBe("follow_type");
  });

  it("demo mode never stores a breakdown name", async () => {
    await runTick(env, NOW);
    expect(await stored()).toBeNull();
  });

  describe("closing call for the previous Pacific day", () => {
    const SINCE = pacificMidnight(NOW);
    const PREV = previousPacificMidnight(SINCE);
    const views = (usagePct = 1) => ({ data: { follower: 1, nonFollower: 2, breakdown: "follow_type" }, raw: {}, usagePct });
    async function setup() {
      await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, 'u', 'u', 0)").run();
      await db
        .prepare(
          "INSERT INTO account_snapshot (account_id, captured_at, capture_minute, window_since, window_until, metric, breakdown_value, value, raw) VALUES (1, ?, ?, ?, ?, 'views', 'FOLLOWER', 1, '{}')",
        )
        .bind(PREV, PREV / MIN, PREV, PREV)
        .run();
    }
    const run = async (closing: () => unknown) => {
      const sinces: number[] = [];
      const client = clientWith((async (since: number) => {
        sinces.push(since);
        return since === PREV ? closing() : views();
      }) as any);
      await runTick(envA, NOW, client);
      return sinces;
    };
    const mainStored = async () =>
      (await db.prepare("SELECT COUNT(*) n FROM account_snapshot WHERE window_since = ?").bind(SINCE).first<any>()).n;
    const acct = () => db.prepare("SELECT * FROM account").first<any>();

    it("a soft failure of the closing call still lets the main call run and store", async () => {
      await setup();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const sinces = await run(() => {
        throw new IgError("other", "weird", 1);
      });
      expect(sinces).toEqual([PREV, SINCE]);
      expect(await mainStored()).toBeGreaterThan(0);
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });

    for (const kind of ["rate_limit", "token", "permission"] as const) {
      it(`a ${kind} failure of the closing call propagates like the main call's would`, async () => {
        await setup();
        const sinces = await run(() => {
          throw new IgError(kind, "stop", 1);
        });
        expect(sinces).toEqual([PREV]);
        expect(await mainStored()).toBe(0);
        expect((await acct()).backoff_step).toBe(1);
      });
    }

    it("a closing call that pushes usage over the guard skips the main call", async () => {
      await setup();
      const sinces = await run(() => views(99));
      expect(sinces).toEqual([PREV]);
      expect(await mainStored()).toBe(0);
    });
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

  it("does not fetch comments for a post past 96 hours", async () => {
    await trackedPost("old", NOW - 5900 * MIN, NOW - 10 * MIN);
    const { client, calls } = stub(async () => []);
    await runTick(env, NOW, client);
    expect(calls).toEqual([]);
  });
  it("a post whose comments permission is missing is retried hourly, not every 5 minutes", async () => {
    await trackedPost("m1", NOW - 30 * MIN, NOW - 2 * MIN);
    await db.prepare("UPDATE media SET comments_error = 'permission', comments_fetched_at = ? WHERE id = 'm1'").bind(NOW - 10 * MIN).run();
    const { client, calls } = stub(async () => []);
    await runTick(env, NOW, client);
    expect(calls).toEqual([]);
    await runTick(env, NOW + 49 * MIN, client);
    expect(calls).toEqual([]);
    await runTick(env, NOW + 50 * MIN, client);
    expect(calls).toEqual(["m1"]);
  });

  it("the hourly comments retry still stops at 96 hours, and other errors keep the 5 minute cadence", async () => {
    await trackedPost("old", NOW - 5900 * MIN, NOW - 10 * MIN);
    await db.prepare("UPDATE media SET comments_error = 'permission', comments_fetched_at = ? WHERE id = 'old'").bind(NOW - 600 * MIN).run();
    await trackedPost("m2", NOW - 30 * MIN, NOW - 2 * MIN);
    await db.prepare("UPDATE media SET comments_error = 'other', comments_fetched_at = ? WHERE id = 'm2'").bind(NOW - 10 * MIN).run();
    const { client, calls } = stub(async () => []);
    await runTick(env, NOW, client);
    expect(calls).toEqual(["m2"]);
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
    let commentCalls = 0;
    client.mediaComments = async () => {
      commentCalls++;
      throw new IgError("permission", "no comments permission", 10);
    };
    await runTick(envA, T, client);
    expect(commentCalls).toBe(1);
    const a = await acct();
    expect(a.fail_streak).toBe(0);
    expect(a.backoff_step).toBe(0);
    expect(a.backoff_until).toBeNull();
    expect(a.last_error).toBeNull();
  });

  it("a throwing follower rebuild adds no soft failure, back-off or last_error", async () => {
    await db.prepare("UPDATE account SET ig_user_id = 'u', username = 'u' WHERE id = 1").run().catch(() => {});
    const fake = new FakeInstagramClient(db, () => T);
    const client = Object.create(fake) as InstagramClient;
    client.recentMedia = async () => ({ data: [], raw: {}, usagePct: 1 });
    client.me = async () => ({ data: { id: "u", username: "u", followersCount: 150, followsCount: 1, mediaCount: 0 }, raw: {}, usagePct: 1 });
    let calls = 0;
    client.followsAndUnfollows = async () => {
      calls++;
      throw new IgError("other", "boom access_token=SECRET", 1);
    };
    await db.prepare("INSERT OR IGNORE INTO account (id, ig_user_id, username, created_at) VALUES (1, 'u', 'u', 0)").run();
    await db.prepare("INSERT OR REPLACE INTO follower_hour (account_id, hour, followers, source) VALUES (1, ?, 150, 'recorded')").bind(Math.floor(T / 3_600_000) * 3_600_000).run();
    const report = await runTick(envA, T, client);
    expect(calls).toBe(1);
    expect(report.profileCaptured).toBe(true);
    const a = await acct();
    expect(a.fail_streak).toBe(0);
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
    await knownAccount();
    const fake = new FakeInstagramClient(db, () => T);
    const client = Object.create(fake) as InstagramClient;
    let calls = 0;
    client.recentMedia = async () => {
      calls++;
      throw tokenErr();
    };
    await runTick(env, T, client);
    await runTick(env, T + MIN, client);
    expect(calls).toBe(2);
    const a = await acct();
    expect(a).not.toBeNull();
    expect(a.backoff_step).toBe(0);
    expect(a.backoff_until).toBeNull();
    expect(a.fail_streak).toBe(0);
  });
});

describe("back-off: hard and soft failures", () => {
  const envA: Env = { ...(baseEnv as Env), DEMO_MODE: undefined, IG_ACCESS_TOKEN: "A" };
  const T = NOW;
  const acct = () => db.prepare("SELECT * FROM account").first<any>();
  const permission = () => new IgError("permission", "blocked", 10);
  const rateLimit = () => new IgError("rate_limit", "slow down", 4);
  const notFound = () => new IgError("not_found", "does not exist or missing permissions", 100);
  const other = () => new IgError("other", "weird", 1);
  const tokenErr = () => new IgError("token", "Error validating access token", 190);
  const METHODS = ["me", "recentMedia", "mediaInsights", "mediaComments", "accountViewsByFollowType"] as const;
  type M = (typeof METHODS)[number];

  /** Counts every client method; a method throws while it has an entry in `failures`. */
  function spy() {
    const fake = new FakeInstagramClient(db, () => T);
    const client = Object.create(fake) as InstagramClient;
    const calls = Object.fromEntries(METHODS.map((m) => [m, 0])) as Record<M, number>;
    const failures: Partial<Record<M, () => Error>> = {};
    for (const m of METHODS) {
      (client as any)[m] = async (...a: any[]) => {
        calls[m]++;
        const f = failures[m];
        if (f) throw f();
        return (fake as any)[m](...a);
      };
    }
    const total = () => METHODS.reduce((n, m) => n + calls[m], 0);
    return { client, calls, failures, total };
  }
  const resetAll = async () => {
    for (const t of ["media_comment", "media_snapshot", "account_snapshot", "account_profile_snapshot", "capture_gap", "media", "demo_media", "account"]) {
      await db.prepare(`DELETE FROM ${t}`).run();
    }
  };
  const tracked = () => trackedPost("m1", T - 10 * MIN, T - 2 * MIN);

  it("a blocking recent-posts failure stops the run after exactly one call", async () => {
    await tracked();
    const { client, calls, failures, total } = spy();
    failures.recentMedia = permission;
    await runTick(envA, T, client);
    expect(total()).toBe(1);
    expect(calls.recentMedia).toBe(1);
    const a = await acct();
    expect(a.backoff_step).toBe(1);
    expect(a.backoff_until).toBe(T + 5 * MIN);
  });

  it("recent posts failing not_found is hard", async () => {
    await tracked();
    const { client, calls, failures } = spy();
    failures.recentMedia = notFound;
    await runTick(envA, T, client);
    expect(calls.mediaInsights).toBe(0);
    expect((await acct()).backoff_step).toBe(1);
  });

  for (const [name, kind] of [["permission", permission], ["rate_limit", rateLimit]] as const) {
    it(`account views failing ${name} pauses, and the next run makes no call`, async () => {
      await tracked();
      const { client, failures, total } = spy();
      failures.accountViewsByFollowType = kind;
      await runTick(envA, T, client);
      expect((await acct()).backoff_step).toBe(1);
      const before = total();
      await runTick(envA, T + MIN, client);
      expect(total()).toBe(before);
    });
  }

  it("the profile poll failing permission pauses", async () => {
    await tracked();
    const { client, failures, total } = spy();
    failures.me = permission;
    await runTick(envA, T, client);
    expect((await acct()).backoff_step).toBe(1);
    const before = total();
    await runTick(envA, T + MIN, client);
    expect(total()).toBe(before);
  });

  it("post insights failing permission is per post: gap recorded, no pause, the run continues", async () => {
    await tracked();
    const { client, calls, failures } = spy();
    failures.mediaInsights = permission;
    await runTick(envA, T, client);
    expect(await count("SELECT COUNT(*) n FROM capture_gap WHERE reason = 'error:permission'")).toBe(1);
    const a = await acct();
    expect(a.backoff_step).toBe(0);
    expect(a.backoff_until).toBeNull();
    expect(a.fail_streak).toBe(0);
    expect(calls.accountViewsByFollowType).toBeGreaterThan(0);
    expect(calls.mediaComments).toBeGreaterThan(0);
  });

  // Final capture opens at age 5760 minutes. Failed attempts are 60 minutes apart, so the third fails at age 5880,
  // exactly the end of the 120 minute grace: only the three-failure rule can complete the post.
  const FINAL_AGE = 5760 * MIN;
  const status = async (id: string) =>
    (await db.prepare("SELECT status FROM media WHERE id = ?").bind(id).first<any>()).status;

  it("a final-stage post failing permission three times is completed, and the run stays clean", async () => {
    await trackedPost("old", T - FINAL_AGE, T - 2000 * MIN);
    const { client, failures } = spy();
    failures.mediaInsights = permission;
    for (const m of [0, 60, 120]) await runTick(envA, T + m * MIN, client);
    expect(await status("old")).toBe("complete");
    const a = await acct();
    expect(a.backoff_step).toBe(0);
    expect(a.backoff_until).toBeNull();
  });

  it("a final-stage post failing permission is not completed after two failures inside the grace", async () => {
    await trackedPost("old", T - FINAL_AGE, T - 2000 * MIN);
    const { client, failures } = spy();
    failures.mediaInsights = permission;
    for (const m of [0, 60]) await runTick(envA, T + m * MIN, client);
    expect(await count("SELECT COUNT(*) n FROM capture_gap WHERE media_id = 'old' AND reason = 'error:permission'")).toBe(2);
    expect(await status("old")).toBe("tracking");
  });

  it("a final-stage post past the 2 hour grace is completed by its first failure (grace rule only)", async () => {
    await trackedPost("old", T - 5881 * MIN, T - 2000 * MIN);
    const { client, failures } = spy();
    failures.mediaInsights = permission;
    await runTick(envA, T, client);
    expect(await count("SELECT COUNT(*) n FROM capture_gap WHERE media_id = 'old' AND reason = 'error:permission'")).toBe(1);
    expect(await status("old")).toBe("complete");
  });

  it("a final-stage post failing rate_limit is recorded before the pause, and completes after three attempts", async () => {
    await trackedPost("old", T - FINAL_AGE, T - 2000 * MIN);
    const { client, failures } = spy();
    failures.mediaInsights = rateLimit;
    await runTick(envA, T, client);
    expect(await count("SELECT COUNT(*) n FROM capture_gap WHERE media_id = 'old' AND reason = 'error:rate_limit'")).toBe(1);
    expect((await acct()).backoff_step).toBe(1);
    expect(await status("old")).toBe("tracking");
    for (const m of [60, 120]) await runTick(envA, T + m * MIN, client);
    expect(await status("old")).toBe("complete");
  });

  it("missing insights permission across the token pauses via account views", async () => {
    await tracked();
    const { client, failures } = spy();
    failures.mediaInsights = permission;
    failures.accountViewsByFollowType = permission;
    await runTick(envA, T, client);
    expect((await acct()).backoff_step).toBe(1);
  });

  it("soft failures on account views and on the profile poll each count toward the streak", async () => {
    for (const m of ["accountViewsByFollowType", "me"] as const) {
      await resetAll();
      await tracked();
      const { client, failures } = spy();
      failures[m] = other;
      await runTick(envA, T, client);
      const a = await acct();
      expect(a.fail_streak).toBe(1);
      expect(a.backoff_until).toBeNull();
    }
  });

  it("a hard failure at account views makes no later call; at the profile poll, no comments call", async () => {
    await tracked();
    let s = spy();
    s.failures.accountViewsByFollowType = permission;
    await runTick(envA, T, s.client);
    expect(s.calls.me).toBe(0);
    expect(s.calls.mediaComments).toBe(0);
    await resetAll();
    await tracked();
    s = spy();
    s.failures.me = permission;
    await runTick(envA, T + 10 * MIN, s.client);
    expect(s.calls.me).toBe(1);
    expect(s.calls.mediaComments).toBe(0);
  });

  it("startBackoff delays match backoffMinutes for steps 1 to 4", async () => {
    await db.prepare("INSERT INTO account (id, created_at) VALUES (1, 0)").run();
    for (const step of [1, 2, 3, 4]) {
      await startBackoff(db, 1, T, "x");
      const a = await acct();
      expect(a.backoff_step).toBe(step);
      expect(a.backoff_until).toBe(T + backoffMinutes(step) * MIN);
    }
  });

  it("post insights failing other records a gap, does not pause and leaves the streak alone", async () => {
    await tracked();
    const { client, failures } = spy();
    failures.mediaInsights = other;
    await runTick(envA, T, client);
    expect(await count("SELECT COUNT(*) n FROM capture_gap WHERE reason = 'error:other'")).toBe(1);
    const a = await acct();
    expect(a.backoff_step).toBe(0);
    expect(a.backoff_until).toBeNull();
    expect(a.fail_streak).toBe(0);
  });

  it("three soft failures in a row pause; the first two do not and still capture posts", async () => {
    await tracked();
    const { client, calls, failures } = spy();
    failures.recentMedia = other;
    for (const m of [0, 1]) {
      const before = calls.mediaInsights;
      await runTick(envA, T + m * MIN, client);
      expect(calls.mediaInsights).toBeGreaterThan(before);
      expect((await acct()).backoff_until).toBeNull();
    }
    await runTick(envA, T + 2 * MIN, client);
    const a = await acct();
    expect(a.fail_streak).toBe(3);
    expect(a.backoff_step).toBe(1);
    expect(a.backoff_until).toBe(T + 2 * MIN + 5 * MIN);
    expect(a.last_error).toContain("weird");
  });

  it("a clean run between soft failures resets the streak", async () => {
    await tracked();
    const { client, failures } = spy();
    const run = async (m: number, fail: boolean) => {
      if (fail) failures.recentMedia = other;
      else delete failures.recentMedia;
      await runTick(envA, T + m * MIN, client);
    };
    await run(0, true);
    await run(1, false);
    expect((await acct()).fail_streak).toBe(0);
    await run(2, true);
    await run(3, true);
    const a = await acct();
    expect(a.fail_streak).toBe(2);
    expect(a.backoff_until).toBeNull();
  });

  it("after a streak pause expires, one more soft failure pauses again at step 2", async () => {
    await tracked();
    const { client, failures } = spy();
    failures.recentMedia = other;
    for (const m of [0, 1, 2]) await runTick(envA, T + m * MIN, client);
    const until = (await acct()).backoff_until;
    await runTick(envA, until, client);
    const a = await acct();
    expect(a.backoff_step).toBe(2);
    expect(a.backoff_until).toBe(until + 30 * MIN);
  });

  it("a clean run after a pause resets everything", async () => {
    await tracked();
    const { client, failures } = spy();
    failures.recentMedia = other;
    for (const m of [0, 1, 2]) await runTick(envA, T + m * MIN, client);
    delete failures.recentMedia;
    await runTick(envA, (await acct()).backoff_until, client);
    const a = await acct();
    expect(a.backoff_step).toBe(0);
    expect(a.backoff_until).toBeNull();
    expect(a.fail_streak).toBe(0);
    expect(a.last_error).toBeNull();
  });

  it("the pause holds partway through the 30 and 60 minute windows", async () => {
    await tracked();
    const { client, failures, total } = spy();
    failures.recentMedia = tokenErr;
    await runTick(envA, T, client);
    await runTick(envA, T + 5 * MIN, client);
    let a = await acct();
    expect(a.backoff_until).toBe(T + 35 * MIN);
    let before = total();
    for (const m of [15, 34]) await runTick(envA, T + m * MIN, client);
    expect(total()).toBe(before);
    await runTick(envA, T + 35 * MIN, client);
    a = await acct();
    expect(a.backoff_until).toBe(T + 95 * MIN);
    before = total();
    for (const m of [65, 94]) await runTick(envA, T + m * MIN, client);
    expect(total()).toBe(before);
  });

  it("a new token that also fails starts again at step 1", async () => {
    await tracked();
    const { client, failures } = spy();
    failures.recentMedia = tokenErr;
    await runTick(envA, T, client);
    await runTick(envA, T + 5 * MIN, client);
    expect((await acct()).backoff_step).toBe(2);
    const t = T + 6 * MIN;
    await runTick({ ...envA, IG_ACCESS_TOKEN: "B" }, t, client);
    const a = await acct();
    expect(a.backoff_step).toBe(1);
    expect(a.backoff_until).toBe(t + 5 * MIN);
  });

  it("a changed IG_USER_ID ends the pause at once", async () => {
    await tracked();
    const { client, failures, total } = spy();
    failures.recentMedia = tokenErr;
    await runTick(envA, T, client);
    const before = total();
    await runTick({ ...envA, IG_USER_ID: "999" }, T + MIN, client);
    expect(total()).toBeGreaterThan(before);
  });

  it("the run that starts a pause returns the stored message", async () => {
    await tracked();
    const { client, failures } = spy();
    failures.recentMedia = tokenErr;
    const r = await runTick(envA, T, client);
    const a = await acct();
    expect(r.error).toBe(a.last_error);
    expect(r.error!.endsWith("UTC.")).toBe(true);
  });

  it("the stored pause message has exactly one full stop before 'Instagram calls are paused'", async () => {
    await db.prepare("INSERT INTO account (id, created_at) VALUES (1, 0)").run();
    const msg = async (reason: string) => {
      await startBackoff(db, 1, T, reason);
      return ((await acct()).last_error as string).replace(/ until .*/, "");
    };
    expect(await msg("weird")).toBe("weird. Instagram calls are paused");
    expect(await msg("Already ends here.")).toBe("Already ends here. Instagram calls are paused");
    expect(await msg("Stop!")).toBe("Stop! Instagram calls are paused");
    expect(await msg("Why?")).toBe("Why? Instagram calls are paused");
  });

  it("overlapping startBackoff calls do not lose an increment", async () => {
    await db.prepare("INSERT INTO account (id, created_at) VALUES (1, 0)").run();
    await Promise.all([startBackoff(db, 1, T, "x"), startBackoff(db, 1, T, "y")]);
    expect((await acct()).backoff_step).toBe(2);
  });
});

describe("post insights capture", () => {
  const T = NOW;
  const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const box = (type: string, payload: number[]) => [...u32(payload.length + 8), ...[...type].map((c) => c.charCodeAt(0)), ...payload];
  const mp4 = new Uint8Array([
    ...box("ftyp", [...[..."isom"].map((c) => c.charCodeAt(0)), 0, 0, 0, 0]),
    ...box("moov", box("mvhd", [0, 0, 0, 0, ...u32(0), ...u32(0), ...u32(1000), ...u32(14200), ...new Array(80).fill(0)])),
  ]);

  /** Fake client with call counters and overridable mediaUrl / accountProfileViews. */
  function spy(opts: { url?: () => Promise<string | null>; views?: () => Promise<number | null>; viewsUsage?: (n: number) => number } = {}) {
    const fake = new FakeInstagramClient(db, () => T);
    const client = Object.create(fake) as InstagramClient;
    const calls = { mediaUrl: [] as string[], profileViews: [] as [number, number][] };
    client.mediaUrl = async (id: string) => {
      calls.mediaUrl.push(id);
      return { data: await (opts.url ? opts.url() : Promise.resolve("https://cdn/v.mp4")), raw: {}, usagePct: 1 };
    };
    client.accountProfileViews = async (since: number, until: number) => {
      calls.profileViews.push([since, until]);
      return { data: await (opts.views ? opts.views() : Promise.resolve(9)), raw: {}, usagePct: opts.viewsUsage ? opts.viewsUsage(calls.profileViews.length) : 1 };
    };
    return { client, calls };
  }
  let fetchCalls = 0;
  beforeEach(() => {
    fetchCalls = 0;
    vi.stubGlobal("fetch", async () => {
      fetchCalls++;
      return new Response(mp4, { status: 206 });
    });
    return () => vi.unstubAllGlobals();
  });
  const media = (id: string) => db.prepare("SELECT length_ms, length_attempts FROM media WHERE id = ?").bind(id).first<any>();
  const pv = (since?: number) =>
    db.prepare("SELECT * FROM account_snapshot WHERE metric='profile_views'" + (since ? " AND window_since=" + since : "")).all<any>();

  it("looks up a new Reel's length once and stores it", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client, calls } = spy();
    await runTick(env, T, client);
    expect(calls.mediaUrl).toEqual(["m1"]);
    expect(fetchCalls).toBe(1);
    expect(await media("m1")).toEqual({ length_ms: 14200, length_attempts: 1 });
    await runTick(env, T + MIN, client);
    expect(calls.mediaUrl).toHaveLength(1);
  });

  it("spaces failed length attempts at least 60 minutes apart", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client, calls } = spy({ url: async () => null });
    await runTick(env, T, client);
    await runTick(env, T + 30 * MIN, client);
    await runTick(env, T + 59 * MIN, client);
    expect(calls.mediaUrl).toHaveLength(1);
    await runTick(env, T + 65 * MIN, client);
    expect(calls.mediaUrl).toHaveLength(2);
  });

  it("a token error from the length lookup propagates and does not count an attempt", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client } = spy({
      url: async () => {
        throw new IgError("token", "Error validating access token", 190);
      },
    });
    const r = await runTick(env, T, client);
    expect(r.error).toContain("Error validating access token");
    expect((await media("m1")).length_attempts).toBe(0);
  });

  it("stores the file source with an automatic length", async () => {
    await demoPost("m1", T - 2 * MIN);
    await runTick(env, T, spy().client);
    expect((await db.prepare("SELECT length_source FROM media WHERE id = 'm1'").first<any>()).length_source).toBe("file");
  });

  it("a manual length survives later ticks", async () => {
    await demoPost("m1", T - 2 * MIN);
    await runTick(env, T - MIN, spy({ url: async () => null }).client); // creates the row, lookup finds nothing
    await db.prepare("UPDATE media SET length_ms = 20000, length_source = 'manual' WHERE id = 'm1'").run();
    const { client, calls } = spy();
    for (let i = 0; i < 3; i++) await runTick(env, T + i * 60 * MIN, client);
    expect(calls.mediaUrl).toEqual([]);
    expect(await db.prepare("SELECT length_ms, length_source FROM media WHERE id = 'm1'").first<any>()).toEqual({ length_ms: 20000, length_source: "manual" });
  });

  it("counts a response without media_url as a failed attempt and stops after 3", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client, calls } = spy({ url: async () => null });
    for (let i = 0; i < 5; i++) await runTick(env, T + i * 60 * MIN, client);
    expect(calls.mediaUrl).toHaveLength(3);
    expect(await media("m1")).toEqual({ length_ms: null, length_attempts: 3 });
    expect(fetchCalls).toBe(0);
  });

  it("counts a thrown lookup or an unreadable file as a failed attempt, and the tick still succeeds", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client } = spy({
      url: async () => {
        throw new IgError("other", "boom", 1);
      },
    });
    const r = await runTick(env, T, client);
    expect(r.error).toBeNull();
    expect(r.mediaCaptured).toEqual(["m1"]);
    expect(await media("m1")).toEqual({ length_ms: null, length_attempts: 1 });
    vi.stubGlobal("fetch", async () => new Response("nope", { status: 403 }));
    const ok = spy();
    await runTick(env, T + 60 * MIN, ok.client);
    expect(await media("m1")).toEqual({ length_ms: null, length_attempts: 2 });
  });

  it("never looks up the length of a non-Reel", async () => {
    await db.prepare("INSERT INTO demo_media (id, posted_at, seed, media_product_type, caption) VALUES ('f1', ?, 7, 'FEED', 'x')").bind(T - 2 * MIN).run();
    const { client, calls } = spy();
    await runTick(env, T, client);
    expect(calls.mediaUrl).toEqual([]);
    expect(await media("f1")).toEqual({ length_ms: null, length_attempts: 0 });
  });

  it("does not look up the length when the media capture failed", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client, calls } = spy();
    client.mediaInsights = async () => {
      throw new IgError("other", "weird", 1);
    };
    await runTick(env, T, client);
    expect(calls.mediaUrl).toEqual([]);
  });

  it("writes the new snapshot columns", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client } = spy();
    client.mediaInsights = async () => ({
      data: { views: 10, reach: 8, likes: 1, comments: 0, shares: 1, saved: 0, totalInteractions: 2, follows: null, profileVisits: null, skipRate: 0.28, avgWatchMs: 4200, totalWatchMs: 42000, reposts: 3 },
      raw: {},
      usagePct: 1,
    });
    await runTick(env, T, client);
    const s = await db.prepare("SELECT skip_rate, avg_watch_ms, total_watch_ms, reposts FROM media_snapshot WHERE media_id='m1'").first<any>();
    expect(s).toEqual({ skip_rate: 0.28, avg_watch_ms: 4200, total_watch_ms: 42000, reposts: 3 });
  });

  describe("reel watch-time backfill", () => {
    const ins = (over: Partial<{ skipRate: number | null; avgWatchMs: number | null }> = {}) => ({
      views: 10, reach: 8, likes: 1, comments: 0, shares: 1, saved: 0, totalInteractions: 2, follows: null, profileVisits: null,
      skipRate: 0.31, avgWatchMs: 5200, totalWatchMs: null, reposts: null, ...over,
    });
    function bf(result: () => Promise<any> | any = () => ins()) {
      const { client } = spy();
      const calls: string[] = [];
      client.mediaInsights = async (id: string) => {
        calls.push(id);
        return { data: await result(), raw: {}, usagePct: 1 };
      };
      return { client, calls };
    }
    async function finished(id: string, postedAt: number, o: { status?: string; type?: string; attempts?: number; triedAt?: number | null; snap?: string } = {}) {
      await db.prepare("INSERT OR IGNORE INTO account (id, ig_user_id, username, created_at) VALUES (1, 'demo-ig-user', 'demo_creator', 0)").run();
      await db
        .prepare("INSERT INTO media (id, account_id, posted_at, detected_at, status, media_product_type, backfill_attempts, backfill_tried_at) VALUES (?, 1, ?, ?, ?, ?, ?, ?)")
        .bind(id, postedAt, postedAt, o.status ?? "complete", o.type ?? "REELS", o.attempts ?? 0, o.triedAt ?? null)
        .run();
      if (o.snap) {
        await db.prepare(`INSERT INTO media_snapshot (media_id, captured_at, capture_minute, minutes_since_post, raw, ${o.snap}) VALUES (?, ?, ?, 0, '{}', 1)`).bind(id, postedAt + MIN, Math.floor((postedAt + MIN) / MIN)).run();
      }
    }
    const row = (id: string) => db.prepare("SELECT status, backfill_skip_rate, backfill_avg_watch_ms, backfill_at, backfill_attempts, backfill_tried_at FROM media WHERE id = ?").bind(id).first<any>();
    const OLD = T - 714 * 60 * MIN;

    it("fetches a finished Reel without readings once and stores both values", async () => {
      await finished("r1", OLD);
      const { client, calls } = bf();
      await runTick(env, T, client);
      expect(calls).toEqual(["r1"]);
      expect(await row("r1")).toEqual({ status: "complete", backfill_skip_rate: 0.31, backfill_avg_watch_ms: 5200, backfill_at: T, backfill_attempts: 1, backfill_tried_at: T });
      await runTick(env, T + 120 * MIN, client);
      expect(calls).toEqual(["r1"]);
      expect(await count("SELECT COUNT(*) n FROM media_snapshot WHERE media_id='r1'")).toBe(0);
      expect(await count("SELECT COUNT(*) n FROM capture_gap WHERE media_id='r1'")).toBe(0);
    });

    it("stores one value when Instagram returned only one", async () => {
      await finished("r1", OLD);
      const { client } = bf(() => ins({ skipRate: null }));
      await runTick(env, T, client);
      expect(await row("r1")).toMatchObject({ backfill_skip_rate: null, backfill_avg_watch_ms: 5200, backfill_at: T });
    });

    it("leaves tracking Reels, photos and Reels with a snapshot reading alone", async () => {
      await finished("t1", T - 2 * MIN, { status: "tracking" });
      await finished("f1", OLD, { type: "FEED" });
      await finished("s1", OLD, { snap: "avg_watch_ms" });
      await finished("s2", OLD, { snap: "skip_rate" });
      // Empty readings, so the tracking Reel has no watch values after its own capture: only its status keeps it out.
      const { client, calls } = bf(() => ins({ skipRate: null, avgWatchMs: null }));
      await runTick(env, T, client);
      expect(calls).toEqual(["t1"]);
      expect(await row("t1")).toMatchObject({ backfill_attempts: 0, backfill_at: null });
      expect((await row("f1")).backfill_attempts).toBe(0);
      expect((await row("s1")).backfill_attempts).toBe(0);
      expect((await row("s2")).backfill_attempts).toBe(0);
    });

    it("a finished Reel whose snapshots have no watch readings is still eligible", async () => {
      await finished("r1", OLD);
      await db.prepare("INSERT INTO media_snapshot (media_id, captured_at, capture_minute, minutes_since_post, raw) VALUES ('r1', ?, ?, 0, '{}')").bind(OLD + MIN, Math.floor((OLD + MIN) / MIN)).run();
      const { client, calls } = bf();
      await runTick(env, T, client);
      expect(calls).toEqual(["r1"]);
      expect((await row("r1")).backfill_at).toBe(T);
    });

    it("an empty result counts an attempt, waits 60 minutes, and stops after 3", async () => {
      await finished("r1", OLD);
      const { client, calls } = bf(() => ins({ skipRate: null, avgWatchMs: null }));
      await runTick(env, T, client);
      expect(await row("r1")).toMatchObject({ backfill_at: null, backfill_attempts: 1, backfill_tried_at: T });
      await runTick(env, T + 59 * MIN, client);
      expect(calls).toHaveLength(1);
      await runTick(env, T + 60 * MIN, client);
      await runTick(env, T + 120 * MIN, client);
      await runTick(env, T + 600 * MIN, client);
      expect(calls).toHaveLength(3);
      expect((await row("r1")).backfill_attempts).toBe(3);
    });

    it("a failed call counts an attempt without a gap, and the tick succeeds", async () => {
      await finished("r1", OLD);
      const { client } = bf(() => {
        throw new IgError("other", "boom", 1);
      });
      const r = await runTick(env, T, client);
      expect(r.error).toBeNull();
      expect(await row("r1")).toMatchObject({ backfill_at: null, backfill_attempts: 1, backfill_tried_at: T });
      expect(await count("SELECT COUNT(*) n FROM capture_gap")).toBe(0);
    });

    it("does not call when the rate-limit guard says skip", async () => {
      await finished("r1", OLD);
      const { client, calls } = bf();
      client.recentMedia = async () => ({ data: [], raw: {}, usagePct: 99 });
      await runTick(env, T, client);
      expect(calls).toEqual([]);
      expect((await row("r1")).backfill_attempts).toBe(0);
    });

    it("a token error propagates and does not count an attempt", async () => {
      await finished("r1", OLD);
      const { client } = bf(() => {
        throw new IgError("token", "Error validating access token", 190);
      });
      const r = await runTick(env, T, client);
      expect(r.error).toContain("Error validating access token");
      expect((await row("r1")).backfill_attempts).toBe(0);
    });

    it("a rate-limit error stops the run, records no gap and counts no attempt", async () => {
      await finished("r1", OLD);
      await finished("r2", OLD - MIN);
      const { client, calls } = bf(() => {
        throw new IgError("rate_limit", "slow down", 4);
      });
      await runTick(env, T, client);
      expect(calls).toEqual(["r1"]);
      expect(await count("SELECT COUNT(*) n FROM capture_gap")).toBe(0);
      expect((await row("r1")).backfill_attempts).toBe(0);
      expect((await row("r2")).backfill_attempts).toBe(0);
    });

    it("fetches at most 2 per tick, newest first", async () => {
      await finished("a", OLD);
      await finished("b", OLD + 10 * MIN);
      await finished("c", OLD + 20 * MIN);
      const { client, calls } = bf();
      await runTick(env, T, client);
      expect(calls).toEqual(["c", "b"]);
      await runTick(env, T + MIN, client);
      expect(calls).toEqual(["c", "b", "a"]);
    });
  });

  it("captures profile_views with a since-midnight window, then only hourly", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client, calls } = spy();
    await runTick(env, T, client);
    const since = pacificMidnight(T);
    expect(calls.profileViews).toEqual([[since, T]]);
    const rows = (await pv()).results;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ breakdown_value: "", value: 9, window_since: since, window_until: T, captured_at: T });
    await runTick(env, T + 30 * MIN, client);
    await runTick(env, T + 59 * MIN, client);
    expect(calls.profileViews).toHaveLength(1);
    await runTick(env, T + 60 * MIN, client);
    expect(calls.profileViews).toHaveLength(2);
  });

  it("does not disturb the views cadence or the rollover check", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client } = spy();
    await runTick(env, T, client);
    const views = await count("SELECT COUNT(*) n FROM account_snapshot WHERE metric='views'");
    expect(views).toBe(2);
    await runTick(env, T + MIN, client);
    expect(await count("SELECT COUNT(*) n FROM account_snapshot WHERE metric='views'")).toBe(4);
  });

  it("captures no profile_views when no post is under 2 days old", async () => {
    await trackedPost("old", T - 3 * 24 * 60 * MIN, null);
    const { client, calls } = spy();
    await runTick(env, T, client);
    expect(calls.profileViews).toEqual([]);
    expect((await pv()).results).toHaveLength(0);
  });

  for (const [label, views] of [
    ["throws", async () => { throw new IgError("other", "nope", 1); }],
    ["answers null", async () => null],
  ] as const) {
    it(`a profile_views call that ${label} is stored as a null row, not retried within 60 min, and retried at 60`, async () => {
      await demoPost("m1", T - 2 * MIN);
      const { client, calls } = spy({ views });
      const r = await runTick(env, T, client);
      expect(r.error).toBeNull();
      const rows = (await pv()).results;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ value: null, breakdown_value: "", captured_at: T });
      await runTick(env, T + 30 * MIN, client);
      await runTick(env, T + 59 * MIN, client);
      expect(calls.profileViews).toHaveLength(1);
      await runTick(env, T + 60 * MIN, client);
      expect(calls.profileViews).toHaveLength(2);
    });
  }

  it("a rate-limit error from the profile_views call stops the run instead of being swallowed", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client } = spy({ views: async () => { throw new IgError("rate_limit", "slow down", 4); } });
    const r = await runTick(env, T, client);
    expect(r.error).toContain("slow down");
  });

  it("a rate-limit error from the closing profile_views call stops the run", async () => {
    await demoPost("m1", T - 2 * MIN);
    let n = 0;
    const { client } = spy({ views: async () => { if (++n === 2) throw new IgError("rate_limit", "slow down", 4); return 9; } });
    await runTick(env, T, client);
    const r = await runTick(env, pacificMidnight(T + 26 * 3600_000) + 5 * MIN, client);
    expect(r.error).toContain("slow down");
  });

  it("when the closing call pushes usage over the guard, the main profile_views call is skipped with no null row", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client, calls } = spy({ viewsUsage: (n) => (n === 2 ? 90 : 1) });
    await runTick(env, T, client);
    const t2 = pacificMidnight(T + 26 * 3600_000) + 5 * MIN;
    await runTick(env, t2, client);
    expect(calls.profileViews).toHaveLength(2);
    expect((await pv(pacificMidnight(t2))).results).toHaveLength(0);
  });

  it("a rate-limit error from the length lookup stops the run and does not count an attempt", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client } = spy({ url: async () => { throw new IgError("rate_limit", "slow down", 4); } });
    const r = await runTick(env, T, client);
    expect(r.error).toContain("slow down");
    expect((await media("m1")).length_attempts).toBe(0);
  });

  it("a token error from profile_views propagates", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client } = spy({ views: async () => { throw new IgError("token", "Error validating access token", 190); } });
    const r = await runTick(env, T, client);
    expect(r.error).toContain("Error validating access token");
  });

  it("makes one closing call for the previous Pacific day on the first poll after rollover, and stores it", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client, calls } = spy();
    await runTick(env, T, client);
    const next = pacificMidnight(T + 26 * 3600_000);
    const t2 = next + 5 * MIN;
    await runTick(env, t2, client);
    expect(calls.profileViews).toEqual([[pacificMidnight(T), T], [pacificMidnight(T), t2], [next, t2]]);
    const closing = await db.prepare("SELECT * FROM account_snapshot WHERE metric='profile_views' AND window_since = ? AND captured_at = ?").bind(pacificMidnight(T), t2).all<any>();
    expect(closing.results).toHaveLength(1);
    expect(closing.results[0]).toMatchObject({ window_until: t2, value: 9, breakdown_value: "" });
    expect((await pv(next)).results).toHaveLength(1);
    await runTick(env, t2 + 60 * MIN, client);
    expect(calls.profileViews).toHaveLength(4);
  });

  it("makes no closing call when the newest profile_views row is already today", async () => {
    await demoPost("m1", T - 2 * MIN);
    const { client, calls } = spy();
    await runTick(env, T, client);
    await runTick(env, T + 60 * MIN, client);
    expect(calls.profileViews.map((c) => c[0])).toEqual([pacificMidnight(T), pacificMidnight(T)]);
  });

  it("makes no closing call when no post is young at rollover", async () => {
    await trackedPost("old", T - 3 * 24 * 60 * MIN, null);
    await db.prepare("INSERT INTO account_snapshot (account_id, captured_at, capture_minute, window_since, window_until, metric, breakdown_value, value, raw) VALUES (1, ?, ?, ?, ?, 'profile_views', '', 3, '{}')").bind(T, T / MIN, pacificMidnight(T), T).run();
    const { client, calls } = spy();
    await runTick(env, pacificMidnight(T + 26 * 3600_000) + 5 * MIN, client);
    expect(calls.profileViews).toEqual([]);
  });

});
