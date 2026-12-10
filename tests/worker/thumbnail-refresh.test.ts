import { env as baseEnv } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { isThumbnailRefreshTime, runTick } from "../../src/worker/collector";
import { refreshMediaThumbnails, upsertMedia } from "../../src/worker/db";
import type { Env } from "../../src/worker/env";
import { IgError, RealInstagramClient, type IgMedia, type InstagramClient } from "../../src/worker/ig/client";
import { FakeInstagramClient } from "../../src/worker/ig/fake";

const db = baseEnv.DB;
const env: Env = { ...(baseEnv as Env), DEMO_MODE: "true" };
const MIN = 60_000;
const SCHEDULED = Date.UTC(2027, 0, 15, 6, 7);

const media = (over: Partial<IgMedia> = {}): IgMedia => ({
  id: "m1",
  timestamp: 1000,
  mediaType: "VIDEO",
  mediaProductType: "REELS",
  caption: "cap",
  permalink: "https://i/p/m1",
  thumbnailUrl: "https://cdn/old.jpg",
  ...over,
});
const row = (id = "m1") => db.prepare("SELECT * FROM media WHERE id = ?").bind(id).first<any>();

beforeEach(async () => {
  for (const t of ["media_comment", "media_snapshot", "account_snapshot", "account_profile_snapshot", "capture_gap", "media", "demo_media", "account"]) {
    await db.prepare(`DELETE FROM ${t}`).run();
  }
  await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, 'demo-ig-user', 'u', 0)").run();
});

describe("upsertMedia", () => {
  it("returns true for a new row, false for an existing one", async () => {
    expect(await upsertMedia(db, 1, media(), 5000)).toBe(true);
    expect(await upsertMedia(db, 1, media(), 6000)).toBe(false);
    expect(await upsertMedia(db, 1, media(), 7000)).toBe(false);
  });

  it("refreshes thumbnail, caption and permalink on an existing row, leaving the rest alone", async () => {
    await upsertMedia(db, 1, media(), 5000);
    await db.prepare("UPDATE media SET status = 'complete' WHERE id = 'm1'").run();
    const fresh = media({ thumbnailUrl: "https://cdn/new.jpg", caption: "new cap", permalink: "https://i/p/new", timestamp: 9999, mediaType: "IMAGE" });
    expect(await upsertMedia(db, 2, fresh, 8000)).toBe(false);
    const r = await row();
    expect(r).toMatchObject({ thumbnail_url: "https://cdn/new.jpg", caption: "new cap", permalink: "https://i/p/new" });
    expect(r).toMatchObject({ status: "complete", detected_at: 5000, posted_at: 1000, account_id: 1, media_type: "VIDEO" });
  });

  it("a null fresh thumbnail or permalink does not wipe the stored one", async () => {
    await upsertMedia(db, 1, media(), 5000);
    await upsertMedia(db, 1, media({ thumbnailUrl: null, permalink: null }), 6000);
    expect(await row()).toMatchObject({ thumbnail_url: "https://cdn/old.jpg", permalink: "https://i/p/m1" });
  });
});

describe("refreshMediaThumbnails", () => {
  it("updates only existing rows, never inserts, never touches status or detected_at", async () => {
    await upsertMedia(db, 1, media(), 5000);
    await db.prepare("UPDATE media SET status = 'complete' WHERE id = 'm1'").run();
    const n = await refreshMediaThumbnails(db, [
      { id: "m1", caption: "c2", permalink: "https://i/p/2", thumbnailUrl: "https://cdn/2.jpg" },
      { id: "ghost", caption: "x", permalink: "y", thumbnailUrl: "z" },
    ]);
    expect(n).toBe(1);
    expect((await db.prepare("SELECT COUNT(*) n FROM media").first<any>()).n).toBe(1);
    expect(await row("ghost")).toBeNull();
    expect(await row()).toMatchObject({ thumbnail_url: "https://cdn/2.jpg", caption: "c2", status: "complete", detected_at: 5000, posted_at: 1000 });
  });

  it("keeps the stored thumbnail when the fresh one is null", async () => {
    await upsertMedia(db, 1, media(), 5000);
    await refreshMediaThumbnails(db, [{ id: "m1", caption: "c", permalink: null, thumbnailUrl: null }]);
    expect(await row()).toMatchObject({ thumbnail_url: "https://cdn/old.jpg", permalink: "https://i/p/m1" });
  });
});

describe("isThumbnailRefreshTime", () => {
  it("is true only at 00/06/12/18 UTC, minute 7", () => {
    for (const h of [0, 6, 12, 18]) expect(isThumbnailRefreshTime(Date.UTC(2027, 0, 15, h, 7, 30))).toBe(true);
    expect(isThumbnailRefreshTime(Date.UTC(2027, 0, 15, 6, 6))).toBe(false);
    expect(isThumbnailRefreshTime(Date.UTC(2027, 0, 15, 6, 8))).toBe(false);
    expect(isThumbnailRefreshTime(Date.UTC(2027, 0, 15, 7, 7))).toBe(false);
    expect(isThumbnailRefreshTime(Date.UTC(2027, 0, 15, 5, 7))).toBe(false);
  });
});

describe("RealInstagramClient.mediaThumbnails", () => {
  const page = (ids: string[], after?: string) => ({
    data: ids.map((id) => ({ id, caption: `c${id}`, permalink: `https://p/${id}`, thumbnail_url: `https://t/${id}.jpg` })),
    ...(after ? { paging: { cursors: { after }, next: `https://graph/next?access_token=SECRET&after=${after}` } } : {}),
  });
  const mk = (pages: unknown[]) => {
    const urls: string[] = [];
    const fn = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response(JSON.stringify(pages[Math.min(urls.length - 1, pages.length - 1)]), { status: 200 });
    }) as typeof fetch;
    return { urls, c: new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: fn }) };
  };

  it("requests the right fields and follows the cursor until no next page", async () => {
    const { urls, c } = mk([page(["a", "b"], "CUR1"), page(["c"])]);
    const r = await c.mediaThumbnails();
    expect(r.data.map((m) => m.id)).toEqual(["a", "b", "c"]);
    expect(r.data[0]).toEqual({ id: "a", caption: "ca", permalink: "https://p/a", thumbnailUrl: "https://t/a.jpg" });
    expect(urls).toHaveLength(2);
    const u0 = new URL(urls[0]!);
    expect(u0.pathname).toContain("/1789/media");
    expect(u0.searchParams.get("fields")).toBe("id,caption,permalink,thumbnail_url");
    expect(u0.searchParams.get("limit")).toBe("50");
    expect(u0.searchParams.get("after")).toBeNull();
    expect(new URL(urls[1]!).searchParams.get("after")).toBe("CUR1");
    expect(JSON.stringify(r.raw)).not.toContain("SECRET");
  });

  it("stops at the page cap", async () => {
    const { urls, c } = mk([page(["a"], "X")]);
    const r = await c.mediaThumbnails(4);
    expect(urls).toHaveLength(4);
    expect(r.data).toHaveLength(4);
  });

  it("uses a default cap of 4 pages", async () => {
    const { urls, c } = mk([page(["a"], "X")]);
    await c.mediaThumbnails();
    expect(urls).toHaveLength(4);
  });
});

describe("FakeInstagramClient.mediaThumbnails", () => {
  it("lists demo posts that exist by now", async () => {
    await db.prepare("INSERT INTO demo_media (id, posted_at, seed, media_product_type, caption) VALUES ('d1', 100, 1, 'REELS', 'x'), ('d2', 99999999999999, 1, 'REELS', 'y')").run();
    const r = await new FakeInstagramClient(db, () => 5000).mediaThumbnails();
    expect(r.data.map((m) => m.id)).toEqual(["d1"]);
  });
});

describe("collector thumbnail refresh", () => {
  const stub = (now: number, calls: { n: number }, fail?: IgError) => {
    const fake = new FakeInstagramClient(db, () => now);
    const client = Object.create(fake) as InstagramClient;
    client.mediaThumbnails = async () => {
      calls.n++;
      if (fail) throw fail;
      return {
        data: [
          { id: "old", caption: "c", permalink: "https://p/old", thumbnailUrl: "https://cdn/fresh.jpg" },
          { id: "unknown", caption: "c", permalink: "p", thumbnailUrl: "t" },
        ],
        raw: {},
        usagePct: 1,
      };
    };
    return client;
  };
  const seedOld = async (now: number) => {
    await db.prepare("INSERT INTO media (id, account_id, thumbnail_url, posted_at, detected_at, status) VALUES ('old', 1, 'https://cdn/expired.jpg', ?, ?, 'complete')").bind(now - 20 * 24 * 60 * MIN, now - 20 * 24 * 60 * MIN).run();
  };

  it("runs on the scheduled minute and refreshes an old post without inserting", async () => {
    await seedOld(SCHEDULED);
    const calls = { n: 0 };
    await runTick(env, SCHEDULED, stub(SCHEDULED, calls));
    expect(calls.n).toBe(1);
    expect(await row("old")).toMatchObject({ thumbnail_url: "https://cdn/fresh.jpg", status: "complete" });
    expect(await row("unknown")).toBeNull();
  });

  it("does not run on other minutes", async () => {
    await seedOld(SCHEDULED);
    const calls = { n: 0 };
    await runTick(env, SCHEDULED + MIN, stub(SCHEDULED + MIN, calls));
    expect(calls.n).toBe(0);
    expect((await row("old")).thumbnail_url).toBe("https://cdn/expired.jpg");
  });

  it("a soft error is noted and the tick continues", async () => {
    await seedOld(SCHEDULED);
    const calls = { n: 0 };
    const r = await runTick(env, SCHEDULED, stub(SCHEDULED, calls, new IgError("other", "boom thumbs")));
    expect(r.error).toContain("boom thumbs");
    expect(r.accountCaptured).toBe(true);
  });
});

describe("collector thumbnail refresh ordering and guards", () => {
  const prodEnv: Env = { ...(baseEnv as Env), DEMO_MODE: undefined, IG_ACCESS_TOKEN: "A" };
  const setup = async () => {
    await db.prepare("DELETE FROM account").run();
    await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, 'u', 'u', 0)").run();
    await db.prepare("INSERT INTO demo_media (id, posted_at, seed, media_product_type, caption) VALUES ('p1', ?, 7, 'REELS', 'x')").bind(SCHEDULED - 2 * MIN).run();
  };
  const mk = (thumbs: () => Promise<any>, recentUsage = 5) => {
    const fake = new FakeInstagramClient(db, () => SCHEDULED);
    const client = Object.create(fake) as InstagramClient;
    const calls = { n: 0 };
    client.recentMedia = async (n) => ({ ...(await fake.recentMedia(n)), usagePct: recentUsage });
    client.mediaThumbnails = async () => {
      calls.n++;
      return thumbs();
    };
    return { client, calls };
  };

  it("a hard error from the refresh still leaves the tick's snapshot captured and starts back-off", async () => {
    await setup();
    const { client } = mk(async () => {
      throw new IgError("rate_limit", "slow down", 4);
    });
    const r = await runTick(prodEnv, SCHEDULED, client);
    expect(r.mediaCaptured).toEqual(["p1"]);
    expect((await db.prepare("SELECT COUNT(*) n FROM media_snapshot WHERE media_id='p1'").first<any>()).n).toBe(1);
    const a = await db.prepare("SELECT backoff_step, last_error FROM account").first<any>();
    expect(a.backoff_step).toBe(1);
    expect(a.last_error).toContain("slow down");
  });

  it("a token error from the refresh starts back-off", async () => {
    await setup();
    const { client, calls } = mk(async () => {
      throw new IgError("token", "Error validating access token", 190);
    });
    await runTick(prodEnv, SCHEDULED, client);
    expect(calls.n).toBe(1);
    expect((await db.prepare("SELECT backoff_step FROM account").first<any>()).backoff_step).toBe(1);
  });

  it("is skipped, and counted, when usage is over the rate-limit guard", async () => {
    await setup();
    const { client, calls } = mk(async () => ({ data: [], raw: {}, usagePct: 1 }), 80);
    const r = await runTick(env, SCHEDULED, client);
    expect(calls.n).toBe(0);
    expect(r.skippedForRateLimit).toBeGreaterThan(0);
  });
});

describe("no-op refresh", () => {
  it("upsert with identical values changes nothing; a changed thumbnail still updates", async () => {
    await upsertMedia(db, 1, media(), 5000);
    const same = await refreshMediaThumbnails(db, [{ id: "m1", caption: "cap", permalink: "https://i/p/m1", thumbnailUrl: "https://cdn/old.jpg" }]);
    expect(same).toBe(0);
    const nulls = await refreshMediaThumbnails(db, [{ id: "m1", caption: "cap", permalink: null, thumbnailUrl: null }]);
    expect(nulls).toBe(0);
    const changed = await refreshMediaThumbnails(db, [{ id: "m1", caption: "cap", permalink: "https://i/p/m1", thumbnailUrl: "https://cdn/new.jpg" }]);
    expect(changed).toBe(1);
    expect(await upsertMedia(db, 1, media({ thumbnailUrl: "https://cdn/new.jpg" }), 6000)).toBe(false);
  });
});
