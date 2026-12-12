import { env as baseEnv } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/worker/api";
import { runTick } from "../../src/worker/collector";
import type { Env } from "../../src/worker/env";
import { RealInstagramClient } from "../../src/worker/ig/client";
import accountEmpty from "../fixtures/account-empty.json";
import accountReal from "../fixtures/account-follow-type-real.json";
import type { PostDetail, PostSummary } from "../../src/shared/api-types";

const MIN = 60_000;
const NOW = 1_800_000_000_000;
const db = baseEnv.DB;
const env: Env = {
  ...(baseEnv as Env),
  DEMO_MODE: "false",
  IG_ACCESS_TOKEN: "TOK",
  TOKEN_ENC_KEY: undefined,
  ALLOW_UNAUTHENTICATED: "true",
};

const igTime = (t: number) => new Date(t).toISOString().replace(/\.\d+Z$/, "+0000");
const BASE_METRICS = "views,reach,likes,comments,shares,saved,total_interactions";
const REEL_METRICS = `${BASE_METRICS},reels_skip_rate,ig_reels_avg_watch_time,ig_reels_video_view_total_time,reposts`;
const ALL_METRICS = `${BASE_METRICS},follows,profile_visits,reposts`;

const REEL_POSTED = NOW - 5 * MIN;
const FEED_POSTED = NOW - 2 * MIN;

/** Mocked Graph API: the follow-type breakdown only has results while `split.on` is true. */
function graph() {
  const state = { split: true, insightsMetrics: {} as Record<string, string[]>, lookups: 0, badBreakdown: null as string | null, emptyBreakdown: null as string | null, mediaHtml502: false, accountInsights: [] as string[] };
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  const fn = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    expect(url.origin).toBe("https://graph.facebook.com");
    const path = url.pathname.replace("/v27.0", "");
    if (path === "/me/assigned_instagram_accounts") {
      state.lookups++;
      return json({ data: [{ id: "1789", username: "creator" }] });
    }
    if (path === "/1789") {
      return json({ id: "1789", username: "creator", followers_count: 1000, follows_count: 5, media_count: 2 });
    }
    if (path === "/1789/media") {
      if (state.mediaHtml502) return new Response("<html>Bad Gateway</html>", { status: 502 });
      return json({
        data: [
          { id: "1002", timestamp: igTime(FEED_POSTED), media_type: "IMAGE", media_product_type: "FEED", caption: "f" },
          { id: "1001", timestamp: igTime(REEL_POSTED), media_type: "VIDEO", media_product_type: "REELS", caption: "r" },
        ],
      });
    }
    if (path === "/1789/insights") {
      // The follower-history rebuild (100+ followers) asks for follows_and_unfollows; it isn't an account-views poll.
      if (url.searchParams.get("metric") === "follows_and_unfollows") return json({ data: [] });
      // The hourly profile views capture is not an account-views poll either.
      if (url.searchParams.get("metric") === "profile_views") return json({ data: [{ name: "profile_views", total_value: { value: 7 } }] });
      const breakdown = url.searchParams.get("breakdown")!;
      state.accountInsights.push(breakdown);
      if (breakdown === state.badBreakdown) {
        return new Response(JSON.stringify({ error: { message: "(#100) unsupported breakdown", code: 100 } }), { status: 400 });
      }
      const results = state.split && breakdown !== state.emptyBreakdown
        ? [
            { dimension_values: ["FOLLOWER"], value: 40 },
            { dimension_values: ["NON_FOLLOWER"], value: 60 },
          ]
        : [];
      return json({ data: [{ name: "views", total_value: { value: 100, breakdowns: [{ results }] } }] });
    }
    // Reel length lookup: Instagram omits media_url for some Reels, so no file is ever fetched in these tests.
    if (path === "/1001") return json({ id: "1001" });
    const m = path.match(/^\/(1001|1002)\/insights$/);
    if (m) {
      const requested = url.searchParams.get("metric")!.split(",");
      (state.insightsMetrics[m[1]!] ??= []).push(url.searchParams.get("metric")!);
      const base = m[1] === "1001" ? 100 : 50;
      const bump = state.split ? 0 : 50;
      return json({
        data: requested.map((name) => ({ name, values: [{ value: base + bump }] })),
      });
    }
    return new Response(JSON.stringify({ error: { message: `unmocked ${path}`, code: 1 } }), { status: 404 });
  }) as typeof fetch;
  return { fn, state };
}

/** Behaves like the Workers built-in fetch: throws unless called unbound (this is undefined or globalThis). */
function workersFetch(handler: typeof fetch): typeof fetch {
  return function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    if (this !== undefined && this !== globalThis) {
      throw new TypeError("Illegal invocation: function called with incorrect `this` reference.");
    }
    return handler(input, init);
  } as typeof fetch;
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

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("runTick in real mode (mocked Graph API)", () => {
  it("looks the account up on the first run only, then uses the stored ig_user_id", async () => {
    const g = graph();
    vi.stubGlobal("fetch", workersFetch(g.fn));

    const r1 = await runTick(env, NOW);
    expect(r1.error).toBeNull();
    expect(g.state.lookups).toBe(1);
    expect((await db.prepare("SELECT ig_user_id FROM account").first<any>()).ig_user_id).toBe("1789");

    const r2 = await runTick(env, NOW + MIN);
    expect(r2.error).toBeNull();
    expect(g.state.lookups).toBe(1);
  });

  it("captures a REELS and a FEED post with correct metrics, flags and no unsupported-metric gap", async () => {
    const g = graph();
    const client = new RealInstagramClient("TOK", { fetchFn: g.fn });

    const r1 = await runTick(env, NOW, client);
    expect(r1.error).toBeNull();
    expect(r1.newMedia.sort()).toEqual(["1001", "1002"]);
    expect(r1.mediaCaptured.sort()).toEqual(["1001", "1002"]);
    expect(r1.accountCaptured).toBe(true);
    expect((await db.prepare("SELECT ig_user_id FROM account").first<any>()).ig_user_id).toBe("1789");
    expect(g.state.lookups).toBe(1);

    g.state.split = false; // second tick: breakdown returns no results, counters grow
    const r2 = await runTick(env, NOW + MIN, client);
    expect(r2.error).toBeNull();
    expect(r2.mediaCaptured.sort()).toEqual(["1001", "1002"]);

    // each product type asked for its own metric list
    expect(g.state.insightsMetrics["1001"]![0]).toBe(REEL_METRICS);
    expect(g.state.insightsMetrics["1002"]![0]).toBe(ALL_METRICS);

    // nothing recorded as a failed attempt
    const gaps = await db.prepare("SELECT reason FROM capture_gap").all<{ reason: string }>();
    expect(gaps.results.filter((x) => x.reason.startsWith("error:"))).toEqual([]);
    expect((await db.prepare("SELECT last_error FROM account").first<any>()).last_error).toBeNull();

    // The API passes Date.now() to the split rules; pin it so "none" does not decay into "unavailable".
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const app = createApp();
    const list = (await (await app.request("/api/posts", {}, env)).json()) as PostSummary[];
    expect(list.map((p) => p.id)).toEqual(["1002", "1001"]);
    expect(list.every((p) => p.captureCount === 2)).toBe(true);

    const reel = (await (await app.request("/api/posts/1001", {}, env)).json()) as PostDetail;
    expect(reel.post.captureCount).toBe(2);
    expect(reel.post.latest?.views).toBe(150);
    expect(reel.post.latest?.follows).toBeNull(); // not requested for REELS
    expect(reel.minute[5]).toMatchObject({ dViews: 100, quality: "overlap" }); // newer post started at minute 3
    expect(reel.minute[6]).toMatchObject({ dViews: 50, quality: "overlap" });
    expect(reel.minute[4]!.quality).toBe("gap");

    const feed = (await (await app.request("/api/posts/1002", {}, env)).json()) as PostDetail;
    expect(feed.post.latest?.views).toBe(100);
    expect(feed.post.latest?.follows).toBe(100);
    // minute 2: the account window is the Pacific day and Meta has sent no update since the post.
    // No Meta update after the post and the pinned clock is at NOW (minutes after the post): still waiting, so "none".
    expect(feed.minute[2]).toMatchObject({ dViews: 50, quality: "ok", split: "none" });
    // minute 3: the follow-type call returned no results, so there is no estimate
    expect(feed.minute[3]).toMatchObject({ dViews: 50, quality: "ok", split: "none" });
    expect(feed.minute[3]!.estFollower).toBeNull();
  });

  it("remembers the breakdown name that worked, so the next account poll makes one request", async () => {
    const g = graph();
    g.state.badBreakdown = "follow_type";
    vi.stubGlobal("fetch", workersFetch(g.fn));

    const r1 = await runTick(env, NOW);
    expect(r1.error).toBeNull();
    expect(r1.accountCaptured).toBe(true);
    expect(g.state.accountInsights).toEqual(["follow_type", "follower_type"]);
    expect((await db.prepare("SELECT views_breakdown FROM account").first<any>()).views_breakdown).toBe("follower_type");

    g.state.accountInsights.length = 0;
    const r2 = await runTick(env, NOW + MIN);
    expect(r2.accountCaptured).toBe(true);
    expect(g.state.accountInsights).toEqual(["follower_type"]);
  });
});

describe("breakdown detection when one name is empty and the other errors", () => {
  for (const [label, bad, empty, name] of [
    ["state B", "follower_type", "follow_type", "follow_type"],
    ["state A", "follow_type", "follower_type", "follower_type"],
  ] as const) {
    it(`${label}: the name that responded is remembered and the next poll makes one request`, async () => {
      const g = graph();
      g.state.badBreakdown = bad;
      g.state.emptyBreakdown = empty;
      vi.stubGlobal("fetch", workersFetch(g.fn));
      const r1 = await runTick(env, NOW);
      expect(r1.error).toBeNull();
      expect((await db.prepare("SELECT views_breakdown, fail_streak FROM account").first<any>())).toEqual({ views_breakdown: name, fail_streak: 0 });
      g.state.accountInsights.length = 0;
      const r2 = await runTick(env, NOW + MIN);
      expect(r2.error).toBeNull();
      expect(g.state.accountInsights).toEqual([name]);
    });
  }
});

describe("first-run and outage failures through the real client", () => {
  const NO_ACCT = "No Instagram account is assigned to this access token. Connect your professional account in the Meta app's Unified login setup.";
  const MANY_ACCT = "Several Instagram accounts are assigned to this token. Set IG_USER_ID to the one to track.";
  const acct = () => db.prepare("SELECT * FROM account").first<any>();

  function stubFetch(respond: (url: URL) => Response) {
    const urls: string[] = [];
    vi.stubGlobal("fetch", (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return respond(new URL(String(input)));
    }) as typeof fetch);
    return urls;
  }
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("no assigned account: one request, the spec message, pause started", async () => {
    const urls = stubFetch(() => json({ data: [] }));
    const r = await runTick(env, NOW);
    expect(urls).toHaveLength(1);
    const a = await acct();
    expect(a.last_error.startsWith(`${NO_ACCT} Instagram calls are paused until `)).toBe(true);
    expect(r.error).toBe(a.last_error);
    expect(a.backoff_step).toBe(1);
    expect(a.backoff_until).toBe(NOW + 5 * MIN);
  });

  it("two assigned accounts and no IG_USER_ID: one request, the spec message, pause started", async () => {
    const urls = stubFetch(() => json({ data: [{ id: "1789", username: "a" }, { id: "2468", username: "b" }] }));
    await runTick({ ...env, IG_USER_ID: undefined }, NOW);
    expect(urls).toHaveLength(1);
    const a = await acct();
    expect(a.last_error.startsWith(`${MANY_ACCT} Instagram calls are paused until `)).toBe(true);
    expect(a.backoff_step).toBe(1);
  });

  it("the lookup failing with error 190: one request, pause started", async () => {
    const urls = stubFetch(() => json({ error: { message: "Error validating access token", code: 190 } }, 400));
    await runTick(env, NOW);
    expect(urls).toHaveLength(1);
    const a = await acct();
    expect(a.last_error).toContain("Error validating access token");
    expect(a.backoff_step).toBe(1);
    expect(a.backoff_until).toBe(NOW + 5 * MIN);
  });

  it("an HTML 502 on recent posts for a known account is a soft failure: streak 1, no pause", async () => {
    await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, '1789', 'creator', 0)").run();
    const g = graph();
    g.state.mediaHtml502 = true;
    vi.stubGlobal("fetch", workersFetch(g.fn));
    const r = await runTick(env, NOW);
    const a = await acct();
    expect(a.fail_streak).toBe(1);
    expect(a.backoff_step).toBe(0);
    expect(a.backoff_until).toBeNull();
    expect(r.error).toContain("HTTP 502");
    expect(r.profileCaptured).toBe(true);
  });
});

describe("account window is the Pacific day", () => {
  const POSTED = Date.UTC(2026, 11, 6, 5, 28, 25);
  const PACIFIC_DAY = 1796457600; // 2026-12-05 00:00 PST, seconds
  const NEXT_DAY = 1796544000;
  const acct = () => db.prepare("SELECT * FROM account").first<any>();

  function stub(accountBody: unknown, postedAt = POSTED) {
    const requests: { since: number; until: number; breakdown: string }[] = [];
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    vi.stubGlobal("fetch", workersFetch((async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const path = url.pathname.replace("/v27.0", "");
      if (path === "/1001") return json({ id: "1001" });
      if (path === "/1789/insights" && url.searchParams.get("metric") === "profile_views") {
        return json({ data: [{ name: "profile_views", total_value: { value: 7 } }] });
      }
      if (path === "/1789/insights") {
        requests.push({
          since: Number(url.searchParams.get("since")),
          until: Number(url.searchParams.get("until")),
          breakdown: url.searchParams.get("breakdown")!,
        });
        return json(accountBody);
      }
      if (path === "/1789") return json({ id: "1789", username: "creator", followers_count: 1, follows_count: 1, media_count: 1 });
      if (path === "/1789/media")
        return json({ data: [{ id: "1001", timestamp: igTime(postedAt), media_type: "VIDEO", media_product_type: "REELS", caption: "r" }] });
      if (path === "/1001/insights")
        return json({ data: url.searchParams.get("metric")!.split(",").map((name) => ({ name, values: [{ value: 1 }] })) });
      return new Response(JSON.stringify({ error: { message: `unmocked ${path}`, code: 1 } }), { status: 404 });
    }) as typeof fetch));
    return requests;
  }
  const seed = () =>
    db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, '1789', 'creator', 0)").run();

  it("asks Meta for the Pacific day, not the post time", async () => {
    await seed();
    const requests = stub(accountReal);
    const now = Date.UTC(2026, 11, 6, 7, 43);
    const r = await runTick(env, now);
    expect(r.error).toBeNull();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ since: PACIFIC_DAY, breakdown: "follow_type" });
    const rows = await db
      .prepare("SELECT window_since, breakdown_value, value FROM account_snapshot WHERE metric = 'views' ORDER BY breakdown_value")
      .all<any>();
    expect(rows.results).toEqual([
      { window_since: PACIFIC_DAY * 1000, breakdown_value: "FOLLOWER", value: 23 },
      { window_since: PACIFIC_DAY * 1000, breakdown_value: "NON_FOLLOWER", value: 1417 },
    ]);
    expect(r.accountSplitEmpty).toBe(false);
  });

  it("empty answer is stored as nulls, flagged, and does not mark health as failing", async () => {
    await seed();
    stub(accountEmpty);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await runTick(env, Date.UTC(2026, 11, 6, 7, 43));
    expect(r.accountSplitEmpty).toBe(true);
    expect(r.error).toBeNull();
    expect((await acct()).last_error).toBeNull();
    const rows = await db.prepare("SELECT value FROM account_snapshot WHERE metric = 'views'").all<any>();
    expect(rows.results).toHaveLength(2);
    expect(rows.results.every((x) => x.value === null)).toBe(true);
    expect(warn).toHaveBeenCalledWith("account split: Meta returned no data for window since 2026-12-05T08:00:00.000Z");
    warn.mockRestore();
  });

  it("closes the previous day at Pacific midnight", async () => {
    await seed();
    // Posted 07:30 so the account poll runs every minute and is due at both ticks.
    const requests = stub(accountReal, Date.UTC(2026, 11, 6, 7, 30));
    await runTick(env, Date.UTC(2026, 11, 6, 7, 59));
    expect(requests).toHaveLength(1);
    const t2 = Date.UTC(2026, 11, 6, 8, 0);
    await runTick(env, t2);
    expect(requests.slice(1).map((x) => x.since)).toEqual([PACIFIC_DAY, NEXT_DAY]);
    expect(requests[1]!.until).toBe(t2 / 1000);
    const rows = await db
      .prepare("SELECT DISTINCT window_since FROM account_snapshot WHERE capture_minute = ? ORDER BY window_since")
      .bind(t2 / MIN)
      .all<any>();
    expect(rows.results.map((x) => x.window_since)).toEqual([PACIFIC_DAY * 1000, NEXT_DAY * 1000]);
  });

  it("no closing call when the stored window is older than yesterday", async () => {
    await seed();
    const requests = stub(accountReal, Date.UTC(2026, 11, 6, 7, 30));
    const old = (PACIFIC_DAY - 2 * 86400) * 1000;
    await db
      .prepare("INSERT INTO account_snapshot (account_id, captured_at, capture_minute, window_since, window_until, metric, breakdown_value, value, raw) VALUES (1, ?, ?, ?, ?, 'views', 'FOLLOWER', 1, '{}')")
      .bind(old, old / MIN, old, old)
      .run();
    await runTick(env, Date.UTC(2026, 11, 6, 8, 0));
    expect(requests).toHaveLength(1);
    expect(requests[0]!.since).toBe(NEXT_DAY);
  });
});
