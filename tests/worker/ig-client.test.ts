import { afterEach, describe, expect, it, vi } from "vitest";
import { GRAPH_BASE, IgError, RealInstagramClient, scrubSecrets } from "../../src/worker/ig/client";
import insightsPartial from "../fixtures/insights-partial.json";
import insightsFull from "../fixtures/insights-full.json";
import err100 from "../fixtures/error-100-profile-visits.json";
import err190 from "../fixtures/error-190.json";
import accountFt from "../fixtures/account-follow-type.json";
import followsFx from "../fixtures/follows-unfollows.json";
import accountReal from "../fixtures/account-follow-type-real.json";
import accountEmpty from "../fixtures/account-empty.json";
import err100Follower from "../fixtures/error-100-follower-type.json";
import accountNone from "../fixtures/account-no-breakdown.json";
import meFx from "../fixtures/profile.json";
import assigned from "../fixtures/assigned-accounts.json";
import assignedTwo from "../fixtures/assigned-accounts-two.json";
import assignedNone from "../fixtures/assigned-accounts-none.json";
import mediaList from "../fixtures/media-list.json";
import commentsFx from "../fixtures/comments.json";
import err10Comments from "../fixtures/error-10-comments.json";

function mockFetch(responses: { body: unknown; status?: number; headers?: Record<string, string> }[]) {
  const urls: string[] = [];
  const fn = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    const r = responses[Math.min(urls.length - 1, responses.length - 1)]!;
    return new Response(JSON.stringify(r.body), {
      status: r.status ?? 200,
      headers: { "content-type": "application/json", ...(r.headers ?? {}) },
    });
  }) as typeof fetch;
  return { fn, urls };
}

describe("RealInstagramClient default fetch", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("calls the global fetch unbound when no fetchFn is injected", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", function (this: unknown, input: RequestInfo | URL) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError("Illegal invocation: function called with incorrect `this` reference.");
      }
      urls.push(String(input));
      return Promise.resolve(new Response(JSON.stringify(meFx), { status: 200, headers: { "content-type": "application/json" } }));
    });
    const c = new RealInstagramClient("TOK", { igUserId: "1789" });
    await expect(c.me()).resolves.toBeDefined();
    expect(urls).toHaveLength(1);
  });
});

describe("RealInstagramClient", () => {
  it("parses partial insights", async () => {
    const { fn, urls } = mockFetch([{ body: insightsPartial }]);
    const c = new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: fn });
    const r = await c.mediaInsights("1001", "REELS");
    expect(r.data.shares).toBeNull();
    expect(r.data.views).toBe(1200);
    expect(r.data.totalInteractions).toBe(100);
    expect(r.data.profileVisits).toBe(40);
    expect(urls[0]).toContain(`${GRAPH_BASE}/1001/insights`);
    expect(urls[0]).toContain("access_token=TOK");
  });

  it("retries without unsupported metric", async () => {
    const { fn, urls } = mockFetch([{ body: err100, status: 400 }, { body: insightsFull }]);
    const c = new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: fn });
    const r = await c.mediaInsights("1001", "FEED");
    expect(urls).toHaveLength(2);
    expect(urls[1]).not.toContain("profile_visits");
    expect(r.data.profileVisits).toBeNull();
    expect(r.data.shares).toBe(7);
  });

  it("throws unsupported_metric when #100 names no requested metric", async () => {
    const body = { error: { message: "(#100) Unsupported get request", type: "OAuthException", code: 100 } };
    const c = new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: mockFetch([{ body, status: 400 }]).fn });
    await expect(c.mediaInsights("1001", "FEED")).rejects.toMatchObject({ kind: "unsupported_metric", code: 100 });
  });

  it("maps token error", async () => {
    const c = new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: mockFetch([{ body: err190, status: 400 }]).fn });
    const e = await c.me().catch((x) => x);
    expect(e).toBeInstanceOf(IgError);
    expect(e.kind).toBe("token");
    expect(e.code).toBe(190);
  });

  it("maps permission and rate limit errors", async () => {
    const mk = (code: number) => ({ error: { message: "x", type: "OAuthException", code } });
    const cases = [
      [10, "permission"], [200, "permission"], [201, "permission"], [299, "permission"],
      [4, "rate_limit"], [17, "rate_limit"], [32, "rate_limit"], [613, "rate_limit"],
      [80000, "rate_limit"], [80002, "rate_limit"], [80014, "rate_limit"], [341, "rate_limit"], [368, "rate_limit"],
      [190, "token"], [102, "token"],
      [80015, "other"], [300, "other"], [1, "other"],
    ] as const;
    for (const [code, kind] of cases) {
      const c = new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body: mk(code), status: 400 }]).fn });
      await expect(c.me()).rejects.toMatchObject({ kind });
    }
  });

  it("reads usage header", async () => {
    const headers = { "x-business-use-case-usage": JSON.stringify({ "123": [{ call_count: 80, total_time: 10 }] }) };
    const c = new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body: meFx, headers }]).fn });
    expect((await c.me()).usagePct).toBe(80);
  });

  it("reads X-App-Usage header", async () => {
    const headers = { "x-app-usage": JSON.stringify({ call_count: 5, total_cputime: 42, total_time: 7 }) };
    const c = new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body: meFx, headers }]).fn });
    expect((await c.me()).usagePct).toBe(42);
  });

  it("maps me and media", async () => {
    const c = new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body: meFx }, { body: mediaList }]).fn });
    const me = await c.me();
    expect(me.data).toEqual({ id: "1789", username: "creator", followersCount: 1234, followsCount: 56, mediaCount: 78 });
    const m = await c.recentMedia(5);
    expect(m.data[0]).toMatchObject({ id: "m1", timestamp: Date.parse("2026-11-13T10:00:00+0000"), mediaProductType: "REELS", thumbnailUrl: "https://x/t.jpg" });
    expect(m.data[1]).toMatchObject({ caption: null, permalink: null, thumbnailUrl: null });
  });

  it("followsAndUnfollows sends the exact params and parses FOLLOWER/NON_FOLLOWER", async () => {
    const { fn, urls } = mockFetch([{ body: followsFx }]);
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).followsAndUnfollows(1_700_000_000_000, 1_700_086_400_000);
    expect(r.data).toEqual({ follows: 5, unfollows: 2 });
    expect(urls).toHaveLength(1);
    const u = new URL(urls[0]!);
    expect(u.pathname).toMatch(/\/1789\/insights$/);
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      metric: "follows_and_unfollows",
      period: "day",
      metric_type: "total_value",
      breakdown: "follow_type",
      since: "1700000000",
      until: "1700086400",
    });
  });

  it("followsAndUnfollows gives 0/0 for a quiet day (total_value present, no breakdown entries)", async () => {
    for (const total_value of [
      { value: 0, breakdowns: [{ dimension_keys: ["follow_type"], results: [] }] },
      { value: 0 },
    ]) {
      const body = { data: [{ name: "follows_and_unfollows", period: "day", total_value }] };
      const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body }]).fn }).followsAndUnfollows(0, 60_000);
      expect(r.data).toEqual({ follows: 0, unfollows: 0 });
    }
  });

  it("followsAndUnfollows gives nulls when the metric is missing", async () => {
    for (const body of [{ data: [] }, { data: [{ name: "follows_and_unfollows", period: "day" }] }]) {
      const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body }]).fn }).followsAndUnfollows(0, 60_000);
      expect(r.data).toEqual({ follows: null, unfollows: null });
    }
  });

  it("followsAndUnfollows treats a one-sided breakdown as 0 for the missing side", async () => {
    const body = { data: [{ total_value: { value: 3, breakdowns: [{ results: [{ dimension_values: ["FOLLOWER"], value: 3 }] }] } }] };
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body }]).fn }).followsAndUnfollows(0, 60_000);
    expect(r.data).toEqual({ follows: 3, unfollows: 0 });
  });

  it("detects follow_type first on real data", async () => {
    const { fn, urls } = mockFetch([{ body: accountReal }]);
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).accountViewsByFollowType(0, 60_000);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("breakdown=follow_type");
    expect(r.data).toEqual({ follower: 23, nonFollower: 1417, breakdown: "follow_type" });
  });

  it("falls back past a follow_type empty answer to follower_type's real error 100 and returns follow_type with nulls", async () => {
    const { fn, urls } = mockFetch([{ body: accountEmpty }, { body: err100Follower, status: 400 }]);
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).accountViewsByFollowType(0, 60_000);
    expect(r.data).toEqual({ follower: null, nonFollower: null, breakdown: "follow_type" });
    expect(urls).toHaveLength(2);
  });

  it("remembered follow_type + empty answer returns nulls without throwing", async () => {
    const { fn, urls } = mockFetch([{ body: accountEmpty }]);
    const r = await new RealInstagramClient("T", { igUserId: "1789", viewsBreakdown: "follow_type", fetchFn: fn }).accountViewsByFollowType(0, 60_000);
    expect(r.data).toEqual({ follower: null, nonFollower: null, breakdown: null });
    expect(urls).toHaveLength(1);
  });

  it("account call parses the first breakdown (follow_type)", async () => {
    const { fn, urls } = mockFetch([{ body: accountFt }]);
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).accountViewsByFollowType(1_700_000_000_000, 1_700_000_600_000);
    expect(r.data).toEqual({ follower: 200, nonFollower: 300, breakdown: "follow_type" });
    expect(urls[0]).toContain("breakdown=follow_type");
    expect(urls[0]).toContain("since=1700000000");
    expect(urls[0]).toContain("until=1700000600");
    expect(urls[0]).toContain("metric_type=total_value");
  });

  it("falls back to follower_type", async () => {
    const { fn, urls } = mockFetch([{ body: accountNone }, { body: accountFt }]);
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).accountViewsByFollowType(0, 60_000);
    expect(urls).toHaveLength(2);
    expect(urls[1]).toContain("breakdown=follower_type");
    expect(r.data.nonFollower).toBe(300);
  });

  it("returns nulls when neither breakdown has results", async () => {
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body: accountNone }]).fn }).accountViewsByFollowType(0, 60_000);
    expect(r.data).toEqual({ follower: null, nonFollower: null, breakdown: null });
  });

  it("non-JSON 200 throws IgError", async () => {
    const fn = (async () => new Response("<html>oops</html>", { status: 200 })) as typeof fetch;
    const c = new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn });
    await expect(c.me()).rejects.toBeInstanceOf(IgError);
    await expect(c.recentMedia(3)).rejects.toBeInstanceOf(IgError);
    await expect(c.mediaInsights("1001", "FEED")).rejects.toBeInstanceOf(IgError);
    await expect(c.accountViewsByFollowType(0, 60_000)).rejects.toBeInstanceOf(IgError);
  });

  it("me without id throws IgError", async () => {
    const c = new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body: { username: "x" } }]).fn });
    await expect(c.me()).rejects.toMatchObject({ name: "IgError", kind: "other" });
  });

  it("recentMedia rejects unparseable timestamp", async () => {
    const body = { data: [{ id: "m1", timestamp: "not-a-date" }] };
    const c = new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body }]).fn });
    await expect(c.recentMedia(1)).rejects.toMatchObject({ name: "IgError", kind: "other" });
  });

  it("wraps network errors in IgError", async () => {
    const fn = (async () => {
      throw new TypeError("network down");
    }) as typeof fetch;
    await expect(new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).me()).rejects.toMatchObject({ name: "IgError", kind: "other" });
  });

  const REEL_METRICS =
    "views,reach,likes,comments,shares,saved,total_interactions,reels_skip_rate,ig_reels_avg_watch_time,ig_reels_video_view_total_time,reposts";
  const metricsOf = (u: string) => new URL(u).searchParams.get("metric") ?? "";
  const e100 = (message: string, extra: object = {}) => ({ error: { message, type: "OAuthException", code: 100, ...extra } });

  it("REELS requests the 7 reel metrics plus skip rate, watch times and reposts", async () => {
    const { fn, urls } = mockFetch([{ body: insightsFull }]);
    await new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).mediaInsights("1001", "REELS");
    expect(metricsOf(urls[0]!)).toBe(REEL_METRICS);
  });

  it("STORY requests the 6 story metrics plus reposts; FEED and unknown request all 10", async () => {
    const story = mockFetch([{ body: insightsFull }]);
    await new RealInstagramClient("T", { igUserId: "1789", fetchFn: story.fn }).mediaInsights("1001", "STORY");
    expect(metricsOf(story.urls[0]!)).toBe("views,reach,shares,total_interactions,follows,profile_visits,reposts");
    for (const t of ["FEED", ""]) {
      const f = mockFetch([{ body: insightsFull }]);
      await new RealInstagramClient("T", { igUserId: "1789", fetchFn: f.fn }).mediaInsights("1001", t);
      expect(metricsOf(f.urls[0]!).split(",")).toHaveLength(10);
      expect(metricsOf(f.urls[0]!).split(",")).toContain("reposts");
    }
  });

  it("recovers from a two-step #100 sequence", async () => {
    const { fn, urls } = mockFetch([
      { body: e100("(#100) The following metrics are not supported for this media: profile_visits"), status: 400 },
      { body: e100("(#100) The following metrics are not supported for this media: follows"), status: 400 },
      { body: insightsFull },
    ]);
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).mediaInsights("1001", "FEED");
    expect(urls).toHaveLength(3);
    expect(metricsOf(urls[2]!)).not.toMatch(/profile_visits|follows/);
    expect(r.data.shares).toBe(7);
  });

  it("gives up after 6 removals with unsupported_metric", async () => {
    const mk = (m: string) => ({ body: e100(`(#100) metric not supported: ${m}`), status: 400 });
    const { fn, urls } = mockFetch(["follows", "profile_visits", "saved", "shares", "reposts", "comments", "likes"].map(mk));
    await expect(new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).mediaInsights("1001", "FEED")).rejects.toMatchObject({ kind: "unsupported_metric" });
    expect(urls).toHaveLength(7);
  });

  it("parses the new reel metrics, converting skip rate from percent to a 0-1 fraction", async () => {
    const body = {
      data: [
        { name: "views", values: [{ value: 1000 }] },
        { name: "reels_skip_rate", values: [{ value: 28 }] },
        { name: "ig_reels_avg_watch_time", values: [{ value: 4200 }] },
        { name: "ig_reels_video_view_total_time", values: [{ value: 4200000 }] },
        { name: "reposts", values: [{ value: 3 }] },
      ],
    };
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body }]).fn }).mediaInsights("1001", "REELS");
    expect(r.data).toMatchObject({ skipRate: 0.28, avgWatchMs: 4200, totalWatchMs: 4200000, reposts: 3 });
  });

  it("leaves the new fields null when absent", async () => {
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body: insightsFull }]).fn }).mediaInsights("1001", "FEED");
    expect(r.data).toMatchObject({ skipRate: null, avgWatchMs: null, totalWatchMs: null, reposts: null });
  });

  it("removes a rejected reels_skip_rate, retries, and still parses the rest", async () => {
    const ok = { data: [{ name: "views", values: [{ value: 5 }] }, { name: "reposts", values: [{ value: 2 }] }] };
    const { fn, urls } = mockFetch([
      { body: e100("(#100) The following metrics are not supported for this media: reels_skip_rate"), status: 400 },
      { body: ok },
    ]);
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).mediaInsights("1001", "REELS");
    expect(urls).toHaveLength(2);
    expect(metricsOf(urls[1]!)).not.toContain("reels_skip_rate");
    expect(metricsOf(urls[1]!)).toContain("ig_reels_avg_watch_time");
    expect(r.data).toMatchObject({ views: 5, reposts: 2, skipRate: null });
  });

  it("mediaUrl reads media_url, and returns null when Instagram omits it", async () => {
    const a = mockFetch([{ body: { id: "1001", media_url: "https://cdn/x.mp4" } }]);
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: a.fn }).mediaUrl("1001");
    expect(r.data).toBe("https://cdn/x.mp4");
    expect(new URL(a.urls[0]!).pathname).toMatch(/\/1001$/);
    expect(new URL(a.urls[0]!).searchParams.get("fields")).toBe("media_url");
    const b = mockFetch([{ body: { id: "1001" } }]);
    expect((await new RealInstagramClient("T", { igUserId: "1789", fetchFn: b.fn }).mediaUrl("1001")).data).toBeNull();
  });

  it("accountProfileViews asks for a total_value profile_views over the window", async () => {
    const a = mockFetch([{ body: { data: [{ name: "profile_views", total_value: { value: 17 } }] } }]);
    const r = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: a.fn }).accountProfileViews(1_800_000_000_000, 1_800_003_600_000);
    expect(r.data).toBe(17);
    const q = new URL(a.urls[0]!).searchParams;
    expect(new URL(a.urls[0]!).pathname).toMatch(/\/1789\/insights$/);
    expect(q.get("metric")).toBe("profile_views");
    expect(q.get("metric_type")).toBe("total_value");
    expect(q.get("period")).toBe("day");
    expect(q.get("since")).toBe("1800000000");
    expect(q.get("until")).toBe("1800003600");
    const e = mockFetch([{ body: { data: [] } }]);
    expect((await new RealInstagramClient("T", { igUserId: "1789", fetchFn: e.fn }).accountProfileViews(1, 2)).data).toBeNull();
  });

  it("ignores metric names listed after 'must be one of'", async () => {
    const { fn, urls } = mockFetch([
      { body: e100("(#100) metric[0] must be one of the following values: views, reach, likes, comments, shares, saved, total_interactions"), status: 400 },
    ]);
    await expect(new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).mediaInsights("1001", "REELS")).rejects.toMatchObject({ kind: "unsupported_metric" });
    expect(urls).toHaveLength(1);
  });

  it("matches the metric before a 'must be one of' list", async () => {
    const { fn, urls } = mockFetch([
      { body: e100("(#100) follows metric must be one of the following values: views, reach"), status: 400 },
      { body: insightsFull },
    ]);
    await new RealInstagramClient("T", { igUserId: "1789", fetchFn: fn }).mediaInsights("1001", "FEED");
    expect(metricsOf(urls[1]!)).toBe("views,reach,likes,comments,shares,saved,total_interactions,profile_visits,reposts");
  });

  it("code 100 off the insights endpoints is 'other'; subcode 33 is not_found anywhere", async () => {
    const c1 = new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body: e100("bad field"), status: 400 }]).fn });
    await expect(c1.me()).rejects.toMatchObject({ kind: "other", code: 100 });
    const nf = e100("Unsupported get request. Object does not exist", { error_subcode: 33 });
    await expect(new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body: nf, status: 400 }]).fn }).me()).rejects.toMatchObject({ kind: "not_found" });
    await expect(new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body: nf, status: 400 }]).fn }).mediaInsights("1001", "FEED")).rejects.toMatchObject({ kind: "not_found" });
  });

  it("scrubs access_token from text", () => {
    expect(scrubSecrets("GET https://x/me?fields=a&access_token=EAA123abc&b=1 failed")).toBe("GET https://x/me?fields=a&access_token=[redacted]&b=1 failed");
    expect(scrubSecrets("url?access_token=SECRET")).toBe("url?access_token=[redacted]");
  });

  it("never carries the token in error messages (network error and API error)", async () => {
    const net = (async (u: RequestInfo | URL) => {
      throw new TypeError(`fetch failed for ${String(u)}`);
    }) as typeof fetch;
    const e1 = await new RealInstagramClient("SECRETTOK", { igUserId: "1789", fetchFn: net }).me().catch((x) => x);
    expect(e1.message).not.toContain("SECRETTOK");
    const body = { error: { message: "bad request access_token=SECRETTOK", code: 1 } };
    const e2 = await new RealInstagramClient("SECRETTOK", { igUserId: "1789", fetchFn: mockFetch([{ body, status: 400 }]).fn }).me().catch((x) => x);
    expect(e2.message).not.toContain("SECRETTOK");
  });

  it("mediaComments requests one page and maps fields", async () => {
    const { fn, urls } = mockFetch([{ body: commentsFx }]);
    const r = await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: fn }).mediaComments("123");
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("/123/comments");
    expect(decodeURIComponent(urls[0]!)).toContain("fields=id,text,username,like_count,timestamp");
    expect(urls[0]).toContain("limit=50");
    expect(r.data).toEqual([
      { id: "c1", text: "Love this one", username: "sample_user_one", likeCount: 12, timestamp: Date.parse("2026-12-02T10:00:00+0000") },
      { id: "c2", text: "Where was this shot?", username: null, likeCount: 3, timestamp: Date.parse("2026-12-02T10:05:00+0000") },
      { id: "c3", text: "Saving this for later", username: "sample_user_three", likeCount: 0, timestamp: Date.parse("2026-12-02T10:10:00+0000") },
    ]);
  });

  it("mediaComments skips a malformed comment and keeps the rest", async () => {
    const body = {
      data: [
        { id: "c1", text: "first", like_count: 1, timestamp: "2026-12-02T10:00:00+0000" },
        { id: "c2", text: "bad time", like_count: 1, timestamp: "not a date" },
        { id: "c3", text: "third", username: "u3", like_count: 2, timestamp: "2026-12-02T10:10:00+0000" },
      ],
    };
    const r = await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: mockFetch([{ body }]).fn }).mediaComments("123");
    expect(r.data.map((c) => c.id)).toEqual(["c1", "c3"]);
  });

  it("mediaComments maps Graph error 10 to a permission error", async () => {
    const { fn } = mockFetch([{ body: err10Comments, status: 400 }]);
    const e = await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: fn }).mediaComments("123").catch((x) => x);
    expect(e).toBeInstanceOf(IgError);
    expect(e.kind).toBe("permission");
  });

  const noIgUrl = (urls: string[]) => urls.every((u) => !u.includes("graph.instagram.com"));
  const NO_ACCT = "No Instagram account is assigned to this access token. Connect your professional account in the Meta app's Unified login setup.";
  const MANY_ACCT = "Several Instagram accounts are assigned to this token. Set IG_USER_ID to the one to track.";

  it("uses the Facebook Graph host and version", () => {
    expect(GRAPH_BASE).toBe("https://graph.facebook.com/v27.0");
  });

  it("me() with no id known looks up the assigned account, then reads the profile", async () => {
    const { fn, urls } = mockFetch([{ body: assigned }, { body: meFx }]);
    const r = await new RealInstagramClient("TOK", { fetchFn: fn }).me();
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain("https://graph.facebook.com/v27.0/me/assigned_instagram_accounts?");
    expect(new URL(urls[0]!).searchParams.get("fields")).toBe("id,username");
    expect(urls[1]).toContain("https://graph.facebook.com/v27.0/1789?");
    expect(new URL(urls[1]!).searchParams.get("fields")).toBe("id,username,followers_count,follows_count,media_count");
    expect(r.data).toEqual({ id: "1789", username: "creator", followersCount: 1234, followsCount: 56, mediaCount: 78 });
    expect(noIgUrl(urls)).toBe(true);
  });

  it("me() with a known id makes one request", async () => {
    const { fn, urls } = mockFetch([{ body: meFx }]);
    await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: fn }).me();
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("/v27.0/1789?");
  });

  it("the resolved id is remembered: recentMedia after me() does no second lookup", async () => {
    const { fn, urls } = mockFetch([{ body: assigned }, { body: meFx }, { body: mediaList }]);
    const c = new RealInstagramClient("TOK", { fetchFn: fn });
    await c.me();
    await c.recentMedia(5);
    expect(urls).toHaveLength(3);
    expect(urls[2]).toContain("/v27.0/1789/media?");
  });

  it("no assigned account throws a permission error", async () => {
    const e = await new RealInstagramClient("TOK", { fetchFn: mockFetch([{ body: assignedNone }]).fn }).me().catch((x) => x);
    expect(e).toBeInstanceOf(IgError);
    expect(e.kind).toBe("permission");
    expect(e.message).toBe(NO_ACCT);
  });

  it("two assigned accounts and no preference throws kind other", async () => {
    const e = await new RealInstagramClient("TOK", { fetchFn: mockFetch([{ body: assignedTwo }]).fn }).me().catch((x) => x);
    expect(e).toBeInstanceOf(IgError);
    expect(e.kind).toBe("other");
    expect(e.message).toBe(MANY_ACCT);
  });

  it("two assigned accounts and a preference matching none throws kind other", async () => {
    const e = await new RealInstagramClient("TOK", { preferredUserId: "999", fetchFn: mockFetch([{ body: assignedTwo }]).fn }).me().catch((x) => x);
    expect(e.kind).toBe("other");
    expect(e.message).toBe(MANY_ACCT);
  });

  it("two assigned accounts with a matching preference uses the preferred one", async () => {
    const { fn, urls } = mockFetch([{ body: assignedTwo }, { body: { id: "2468", username: "second" } }]);
    const r = await new RealInstagramClient("TOK", { preferredUserId: "2468", fetchFn: fn }).me();
    expect(urls[1]).toContain("/v27.0/2468?");
    expect(r.data.id).toBe("2468");
  });

  it("recentMedia(5) requests /{id}/media with the same fields and limit", async () => {
    const { fn, urls } = mockFetch([{ body: mediaList }]);
    await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: fn }).recentMedia(5);
    const u = new URL(urls[0]!);
    expect(u.origin + u.pathname).toBe("https://graph.facebook.com/v27.0/1789/media");
    expect(u.searchParams.get("fields")).toBe("id,timestamp,media_type,media_product_type,caption,permalink,thumbnail_url");
    expect(u.searchParams.get("limit")).toBe("5");
  });

  it("recentMedia and accountViewsByFollowType look up the id when not known", async () => {
    const a = mockFetch([{ body: assigned }, { body: mediaList }]);
    await new RealInstagramClient("TOK", { fetchFn: a.fn }).recentMedia(5);
    expect(a.urls[0]).toContain("/me/assigned_instagram_accounts");
    expect(a.urls[1]).toContain("/v27.0/1789/media?");
    const b = mockFetch([{ body: assigned }, { body: accountFt }]);
    await new RealInstagramClient("TOK", { fetchFn: b.fn }).accountViewsByFollowType(0, 60_000);
    expect(b.urls[0]).toContain("/me/assigned_instagram_accounts");
    expect(b.urls[1]).toContain("/v27.0/1789/insights?");
  });

  it("accountViewsByFollowType requests /{id}/insights, follow_type first, then follower_type", async () => {
    const { fn, urls } = mockFetch([{ body: accountNone }, { body: accountFt }]);
    await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: fn }).accountViewsByFollowType(0, 60_000);
    expect(urls[0]).toContain("/v27.0/1789/insights?");
    expect(urls[0]).toContain("breakdown=follow_type");
    expect(urls[1]).toContain("/v27.0/1789/insights?");
    expect(urls[1]).toContain("breakdown=follower_type");
  });

  it("mediaInsights and mediaComments use the media id paths on the new host", async () => {
    const i = mockFetch([{ body: insightsFull }]);
    await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: i.fn }).mediaInsights("9009", "FEED");
    expect(i.urls[0]).toContain("https://graph.facebook.com/v27.0/9009/insights?");
    const c = mockFetch([{ body: commentsFx }]);
    await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: c.fn }).mediaComments("9009");
    expect(c.urls[0]).toContain("https://graph.facebook.com/v27.0/9009/comments?");
    expect(noIgUrl([...i.urls, ...c.urls])).toBe(true);
  });

  it("drops a top-level paging key from every returned raw", async () => {
    const paging = { next: "https://graph.facebook.com/v27.0/1789/media?access_token=SECRET123&after=x" };
    const media = await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: mockFetch([{ body: { ...mediaList, paging } }]).fn }).recentMedia(5);
    expect(media.raw).not.toHaveProperty("paging");
    expect(JSON.stringify(media.raw)).not.toContain("SECRET123");
    const comments = await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: mockFetch([{ body: { ...commentsFx, paging } }]).fn }).mediaComments("123");
    expect(comments.raw).not.toHaveProperty("paging");
    const ins = await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: mockFetch([{ body: { ...insightsFull, paging } }]).fn }).mediaInsights("123", "FEED");
    expect(ins.raw).not.toHaveProperty("paging");
  });

  it("scrubs a bare EAA token echoed in Meta's own error text", async () => {
    expect(scrubSecrets("Malformed access token EAAabcdefghijklmnopqrstuvwxyz123 given")).toBe("Malformed access token [redacted] given");
    const body = { error: { code: 190, message: "Malformed access token EAAabcdefghijklmnopqrstuvwxyz123" } };
    const e = await new RealInstagramClient("TOK", { igUserId: "1789", fetchFn: mockFetch([{ body, status: 400 }]).fn }).me().catch((x) => x);
    expect(e.message).not.toContain("EAAabcdefghijklmnopqrstuvwxyz123");
    expect(e.message).not.toContain("abcdefghijklmnopqrstuvwxyz");
  });

  it("does not redact a token shorter than 8 characters (it would mangle messages)", async () => {
    const body = { error: { code: 1, message: "bad request for T and TOK" } };
    const e = await new RealInstagramClient("T", { igUserId: "1789", fetchFn: mockFetch([{ body, status: 400 }]).fn }).me().catch((x) => x);
    expect(e.message).toBe("bad request for T and TOK");
  });

  it("redacts its own token literally, raw and URL-encoded, from error messages", async () => {
    const tok = "TOKabc/+=";
    const body = { error: { code: 1, message: `bad ${tok} and ${encodeURIComponent(tok)} and ${new URLSearchParams({ t: tok }).toString().slice(2)}` } };
    const e = await new RealInstagramClient(tok, { igUserId: "1789", fetchFn: mockFetch([{ body, status: 400 }]).fn }).me().catch((x) => x);
    expect(e.message).not.toContain("TOKabc");
    expect(e.message).not.toContain(encodeURIComponent(tok));
    const net = (async () => {
      throw new TypeError(`failed ${tok} ${encodeURIComponent(tok)}`);
    }) as typeof fetch;
    const e2 = await new RealInstagramClient(tok, { igUserId: "1789", fetchFn: net }).me().catch((x) => x);
    expect(e2.message).not.toContain("TOKabc");
  });

  describe("views breakdown detection", () => {
    const e100 = { error: { message: "(#100) bad breakdown", type: "OAuthException", code: 100 } };
    const mk = (opts: object, responses: Parameters<typeof mockFetch>[0]) => {
      const m = mockFetch(responses);
      return { c: new RealInstagramClient("T", { igUserId: "1789", fetchFn: m.fn, ...opts }), urls: m.urls };
    };

    it("falls through to follower_type when follow_type errors with a non-hard error", async () => {
      const { c, urls } = mk({}, [{ body: e100, status: 400 }, { body: accountFt }]);
      const r = await c.accountViewsByFollowType(0, 60_000);
      expect(r.data).toEqual({ follower: 200, nonFollower: 300, breakdown: "follower_type" });
      expect(urls).toHaveLength(2);
      expect(urls[0]).toContain("breakdown=follow_type");
      expect(urls[1]).toContain("breakdown=follower_type");
    });

    it("a stored name is tried first and is the only one requested, even when it is not the default-first name", async () => {
      const { c, urls } = mk({ viewsBreakdown: "follower_type" }, [{ body: accountFt }]);
      const r = await c.accountViewsByFollowType(0, 60_000);
      expect(urls).toHaveLength(1);
      expect(urls[0]).toContain("breakdown=follower_type");
      expect(urls[0]).not.toContain("breakdown=follow_type");
      expect(r.data.breakdown).toBe("follower_type");
    });

    it("a stored name that fails throws and tries nothing else", async () => {
      const { c, urls } = mk({ viewsBreakdown: "follow_type" }, [{ body: e100, status: 400 }, { body: accountFt }]);
      await expect(c.accountViewsByFollowType(0, 60_000)).rejects.toMatchObject({ code: 100 });
      expect(urls).toHaveLength(1);
    });

    it("a hard error on the first name is thrown with no second request", async () => {
      for (const code of [10, 190, 4]) {
        const { c, urls } = mk({}, [{ body: { error: { message: "x", code } }, status: 400 }, { body: accountFt }]);
        await expect(c.accountViewsByFollowType(0, 60_000)).rejects.toBeInstanceOf(IgError);
        expect(urls).toHaveLength(1);
      }
    });

    it("when both names fail, the second error is thrown", async () => {
      const second = { error: { message: "second failed", code: 1 } };
      const { c, urls } = mk({}, [{ body: e100, status: 400 }, { body: second, status: 400 }]);
      await expect(c.accountViewsByFollowType(0, 60_000)).rejects.toMatchObject({ message: "second failed" });
      expect(urls).toHaveLength(2);
    });

    it("state A: empty first then a soft-failing second returns the first name with nulls, no throw", async () => {
      const { c, urls } = mk({}, [{ body: accountNone }, { body: e100, status: 400 }]);
      const r = await c.accountViewsByFollowType(0, 60_000);
      expect(r.data).toEqual({ follower: null, nonFollower: null, breakdown: "follow_type" });
      expect(urls).toHaveLength(2);
    });

    it("state B: soft-failing first then an empty second returns the second name with nulls, no throw", async () => {
      const { c, urls } = mk({}, [{ body: e100, status: 400 }, { body: accountNone }]);
      const r = await c.accountViewsByFollowType(0, 60_000);
      expect(r.data).toEqual({ follower: null, nonFollower: null, breakdown: "follower_type" });
      expect(urls).toHaveLength(2);
    });

    it("a hard error on the second name after an empty or failed first is thrown", async () => {
      for (const first of [{ body: accountNone }, { body: e100, status: 400 }]) {
        const { c } = mk({}, [first, { body: { error: { message: "x", code: 190 } }, status: 400 }]);
        await expect(c.accountViewsByFollowType(0, 60_000)).rejects.toMatchObject({ kind: "token" });
      }
    });

    it("both empty returns nulls with breakdown null", async () => {
      const { c } = mk({}, [{ body: accountNone }]);
      expect((await c.accountViewsByFollowType(0, 60_000)).data).toEqual({ follower: null, nonFollower: null, breakdown: null });
    });
  });

  describe("id format checks", () => {
    const BAD = "Unexpected Instagram account ID format";

    it("a malformed account id (stored or looked up) throws before any request that uses it", async () => {
      for (const bad of ["abc", "17/../me", "1789?x=1", "12 3"]) {
        const m = mockFetch([{ body: meFx }]);
        const c = new RealInstagramClient("T", { igUserId: bad, fetchFn: m.fn });
        for (const call of [() => c.me(), () => c.recentMedia(5), () => c.accountViewsByFollowType(0, 60_000)]) {
          await expect(call()).rejects.toMatchObject({ name: "IgError", kind: "other", message: BAD });
        }
        expect(m.urls).toHaveLength(0);
      }
      const looked = mockFetch([{ body: { data: [{ id: "not-numeric", username: "x" }] } }, { body: meFx }]);
      await expect(new RealInstagramClient("T", { fetchFn: looked.fn }).me()).rejects.toMatchObject({ kind: "other", message: BAD });
      expect(looked.urls).toHaveLength(1);
    });

    it("a malformed media id makes no request", async () => {
      for (const bad of ["../me", "12 3", "m1", "1/2", ""]) {
        const m = mockFetch([{ body: insightsFull }]);
        const c = new RealInstagramClient("T", { igUserId: "1789", fetchFn: m.fn });
        await expect(c.mediaInsights(bad, "FEED")).rejects.toMatchObject({ kind: "other" });
        await expect(c.mediaComments(bad)).rejects.toMatchObject({ kind: "other" });
        expect(m.urls).toHaveLength(0);
      }
    });

    it("a media id with an underscore is allowed", async () => {
      const m = mockFetch([{ body: insightsFull }]);
      await new RealInstagramClient("T", { igUserId: "1789", fetchFn: m.fn }).mediaInsights("123_456", "FEED");
      expect(m.urls[0]).toContain("/123_456/insights");
    });

    it("the preferred user id is trimmed", async () => {
      const { fn, urls } = mockFetch([{ body: assignedTwo }, { body: { id: "2468", username: "second" } }]);
      await new RealInstagramClient("TOK", { preferredUserId: " 2468\n", fetchFn: fn }).me();
      expect(urls[1]).toContain("/v27.0/2468?");
    });
  });
});
