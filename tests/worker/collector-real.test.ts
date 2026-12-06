import { env as baseEnv } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/worker/api";
import { runTick } from "../../src/worker/collector";
import type { Env } from "../../src/worker/env";
import { RealInstagramClient } from "../../src/worker/ig/client";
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
const REEL_METRICS = "views,reach,likes,comments,shares,saved,total_interactions";
const ALL_METRICS = `${REEL_METRICS},follows,profile_visits`;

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
    // minute 2: account window restarts at the post, no baseline yet
    expect(feed.minute[2]).toMatchObject({ dViews: 50, quality: "baseline_missing" });
    expect(feed.minute[2]!.estNonFollower).toBeCloseTo(30);
    // minute 3: the follow-type call returned no results, so the split is unavailable
    expect(feed.minute[3]).toMatchObject({ dViews: 50, quality: "no_account_data" });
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
