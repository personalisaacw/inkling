import { describe, expect, it } from "vitest";
import { GRAPH_BASE, IgError, RealInstagramClient, scrubSecrets } from "../../src/worker/ig/client";
import insightsPartial from "../fixtures/insights-partial.json";
import insightsFull from "../fixtures/insights-full.json";
import err100 from "../fixtures/error-100-profile-visits.json";
import err190 from "../fixtures/error-190.json";
import accountFt from "../fixtures/account-follow-type.json";
import accountNone from "../fixtures/account-no-breakdown.json";
import meFx from "../fixtures/me.json";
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

describe("RealInstagramClient", () => {
  it("parses partial insights", async () => {
    const { fn, urls } = mockFetch([{ body: insightsPartial }]);
    const c = new RealInstagramClient("TOK", fn);
    const r = await c.mediaInsights("m1", "REELS");
    expect(r.data.shares).toBeNull();
    expect(r.data.views).toBe(1200);
    expect(r.data.totalInteractions).toBe(100);
    expect(r.data.profileVisits).toBe(40);
    expect(urls[0]).toContain(`${GRAPH_BASE}/m1/insights`);
    expect(urls[0]).toContain("access_token=TOK");
  });

  it("retries without unsupported metric", async () => {
    const { fn, urls } = mockFetch([{ body: err100, status: 400 }, { body: insightsFull }]);
    const c = new RealInstagramClient("TOK", fn);
    const r = await c.mediaInsights("m1", "FEED");
    expect(urls).toHaveLength(2);
    expect(urls[1]).not.toContain("profile_visits");
    expect(r.data.profileVisits).toBeNull();
    expect(r.data.shares).toBe(7);
  });

  it("throws unsupported_metric when #100 names no requested metric", async () => {
    const body = { error: { message: "(#100) Unsupported get request", type: "OAuthException", code: 100 } };
    const c = new RealInstagramClient("TOK", mockFetch([{ body, status: 400 }]).fn);
    await expect(c.mediaInsights("m1", "FEED")).rejects.toMatchObject({ kind: "unsupported_metric", code: 100 });
  });

  it("maps token error", async () => {
    const c = new RealInstagramClient("TOK", mockFetch([{ body: err190, status: 400 }]).fn);
    const e = await c.me().catch((x) => x);
    expect(e).toBeInstanceOf(IgError);
    expect(e.kind).toBe("token");
    expect(e.code).toBe(190);
  });

  it("maps permission and rate limit errors", async () => {
    const mk = (code: number) => ({ error: { message: "x", type: "OAuthException", code } });
    for (const [code, kind] of [[10, "permission"], [200, "permission"], [4, "rate_limit"], [17, "rate_limit"], [32, "rate_limit"], [613, "rate_limit"], [1, "other"]] as const) {
      const c = new RealInstagramClient("T", mockFetch([{ body: mk(code), status: 400 }]).fn);
      await expect(c.me()).rejects.toMatchObject({ kind });
    }
  });

  it("reads usage header", async () => {
    const headers = { "x-business-use-case-usage": JSON.stringify({ "123": [{ call_count: 80, total_time: 10 }] }) };
    const c = new RealInstagramClient("T", mockFetch([{ body: meFx, headers }]).fn);
    expect((await c.me()).usagePct).toBe(80);
  });

  it("reads X-App-Usage header", async () => {
    const headers = { "x-app-usage": JSON.stringify({ call_count: 5, total_cputime: 42, total_time: 7 }) };
    const c = new RealInstagramClient("T", mockFetch([{ body: meFx, headers }]).fn);
    expect((await c.me()).usagePct).toBe(42);
  });

  it("maps me and media", async () => {
    const c = new RealInstagramClient("T", mockFetch([{ body: meFx }, { body: mediaList }]).fn);
    const me = await c.me();
    expect(me.data).toEqual({ id: "1789", username: "creator", followersCount: 1234, followsCount: 56, mediaCount: 78 });
    const m = await c.recentMedia(5);
    expect(m.data[0]).toMatchObject({ id: "m1", timestamp: Date.parse("2026-11-13T10:00:00+0000"), mediaProductType: "REELS", thumbnailUrl: "https://x/t.jpg" });
    expect(m.data[1]).toMatchObject({ caption: null, permalink: null, thumbnailUrl: null });
  });

  it("account call parses follow_type breakdown", async () => {
    const { fn, urls } = mockFetch([{ body: accountFt }]);
    const r = await new RealInstagramClient("T", fn).accountViewsByFollowType(1_700_000_000_000, 1_700_000_600_000);
    expect(r.data).toEqual({ follower: 200, nonFollower: 300 });
    expect(urls[0]).toContain("breakdown=follow_type");
    expect(urls[0]).toContain("since=1700000000");
    expect(urls[0]).toContain("until=1700000600");
    expect(urls[0]).toContain("metric_type=total_value");
  });

  it("falls back to follower_type", async () => {
    const { fn, urls } = mockFetch([{ body: accountNone }, { body: accountFt }]);
    const r = await new RealInstagramClient("T", fn).accountViewsByFollowType(0, 60_000);
    expect(urls).toHaveLength(2);
    expect(urls[1]).toContain("breakdown=follower_type");
    expect(r.data.nonFollower).toBe(300);
  });

  it("returns nulls when neither breakdown has results", async () => {
    const r = await new RealInstagramClient("T", mockFetch([{ body: accountNone }]).fn).accountViewsByFollowType(0, 60_000);
    expect(r.data).toEqual({ follower: null, nonFollower: null });
  });

  it("refreshToken rejects missing access_token", async () => {
    const c = new RealInstagramClient("T", mockFetch([{ body: { expires_in: 100 } }]).fn);
    await expect(c.refreshToken()).rejects.toMatchObject({ name: "IgError", kind: "other" });
  });

  it("refreshToken rejects missing expires_in", async () => {
    const c = new RealInstagramClient("T", mockFetch([{ body: { access_token: "NEW" } }]).fn);
    await expect(c.refreshToken()).rejects.toMatchObject({ name: "IgError", kind: "other" });
  });

  it("non-JSON 200 throws IgError", async () => {
    const fn = (async () => new Response("<html>oops</html>", { status: 200 })) as typeof fetch;
    const c = new RealInstagramClient("T", fn);
    await expect(c.me()).rejects.toBeInstanceOf(IgError);
    await expect(c.recentMedia(3)).rejects.toBeInstanceOf(IgError);
    await expect(c.mediaInsights("m1", "FEED")).rejects.toBeInstanceOf(IgError);
    await expect(c.accountViewsByFollowType(0, 60_000)).rejects.toBeInstanceOf(IgError);
    await expect(c.refreshToken()).rejects.toBeInstanceOf(IgError);
  });

  it("me without id throws IgError", async () => {
    const c = new RealInstagramClient("T", mockFetch([{ body: { username: "x" } }]).fn);
    await expect(c.me()).rejects.toMatchObject({ name: "IgError", kind: "other" });
  });

  it("recentMedia rejects unparseable timestamp", async () => {
    const body = { data: [{ id: "m1", timestamp: "not-a-date" }] };
    const c = new RealInstagramClient("T", mockFetch([{ body }]).fn);
    await expect(c.recentMedia(1)).rejects.toMatchObject({ name: "IgError", kind: "other" });
  });

  it("wraps network errors in IgError", async () => {
    const fn = (async () => {
      throw new TypeError("network down");
    }) as typeof fetch;
    await expect(new RealInstagramClient("T", fn).me()).rejects.toMatchObject({ name: "IgError", kind: "other" });
    await expect(new RealInstagramClient("T", fn).refreshToken()).rejects.toMatchObject({ kind: "other" });
  });

  it("refreshToken", async () => {
    const { fn, urls } = mockFetch([{ body: { access_token: "NEW", token_type: "bearer", expires_in: 5184000 } }]);
    const before = Date.now();
    const r = await new RealInstagramClient("OLD", fn).refreshToken();
    expect(urls[0]).toBe("https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=OLD");
    expect(r.accessToken).toBe("NEW");
    expect(r.expiresAt).toBeGreaterThanOrEqual(before + 5184000_000);
  });

  const REEL_METRICS = "views,reach,likes,comments,shares,saved,total_interactions";
  const metricsOf = (u: string) => new URL(u).searchParams.get("metric") ?? "";
  const e100 = (message: string, extra: object = {}) => ({ error: { message, type: "OAuthException", code: 100, ...extra } });

  it("REELS requests exactly the 7 reel metrics", async () => {
    const { fn, urls } = mockFetch([{ body: insightsFull }]);
    await new RealInstagramClient("T", fn).mediaInsights("m1", "REELS");
    expect(metricsOf(urls[0]!)).toBe(REEL_METRICS);
  });

  it("STORY requests the 6 story metrics; FEED and unknown request all 9", async () => {
    const story = mockFetch([{ body: insightsFull }]);
    await new RealInstagramClient("T", story.fn).mediaInsights("m1", "STORY");
    expect(metricsOf(story.urls[0]!)).toBe("views,reach,shares,total_interactions,follows,profile_visits");
    for (const t of ["FEED", ""]) {
      const f = mockFetch([{ body: insightsFull }]);
      await new RealInstagramClient("T", f.fn).mediaInsights("m1", t);
      expect(metricsOf(f.urls[0]!).split(",")).toHaveLength(9);
    }
  });

  it("recovers from a two-step #100 sequence", async () => {
    const { fn, urls } = mockFetch([
      { body: e100("(#100) The following metrics are not supported for this media: profile_visits"), status: 400 },
      { body: e100("(#100) The following metrics are not supported for this media: follows"), status: 400 },
      { body: insightsFull },
    ]);
    const r = await new RealInstagramClient("T", fn).mediaInsights("m1", "FEED");
    expect(urls).toHaveLength(3);
    expect(metricsOf(urls[2]!)).not.toMatch(/profile_visits|follows/);
    expect(r.data.shares).toBe(7);
  });

  it("gives up after 3 removals with unsupported_metric", async () => {
    const mk = (m: string) => ({ body: e100(`(#100) metric not supported: ${m}`), status: 400 });
    const { fn, urls } = mockFetch([mk("follows"), mk("profile_visits"), mk("saved"), mk("shares")]);
    await expect(new RealInstagramClient("T", fn).mediaInsights("m1", "FEED")).rejects.toMatchObject({ kind: "unsupported_metric" });
    expect(urls).toHaveLength(4);
  });

  it("ignores metric names listed after 'must be one of'", async () => {
    const { fn, urls } = mockFetch([
      { body: e100("(#100) metric[0] must be one of the following values: views, reach, likes, comments, shares, saved, total_interactions"), status: 400 },
    ]);
    await expect(new RealInstagramClient("T", fn).mediaInsights("m1", "REELS")).rejects.toMatchObject({ kind: "unsupported_metric" });
    expect(urls).toHaveLength(1);
  });

  it("matches the metric before a 'must be one of' list", async () => {
    const { fn, urls } = mockFetch([
      { body: e100("(#100) follows metric must be one of the following values: views, reach"), status: 400 },
      { body: insightsFull },
    ]);
    await new RealInstagramClient("T", fn).mediaInsights("m1", "FEED");
    expect(metricsOf(urls[1]!)).toBe("views,reach,likes,comments,shares,saved,total_interactions,profile_visits");
  });

  it("code 100 off the insights endpoints is 'other'; subcode 33 is not_found anywhere", async () => {
    const c1 = new RealInstagramClient("T", mockFetch([{ body: e100("bad field"), status: 400 }]).fn);
    await expect(c1.me()).rejects.toMatchObject({ kind: "other", code: 100 });
    const nf = e100("Unsupported get request. Object does not exist", { error_subcode: 33 });
    await expect(new RealInstagramClient("T", mockFetch([{ body: nf, status: 400 }]).fn).me()).rejects.toMatchObject({ kind: "not_found" });
    await expect(new RealInstagramClient("T", mockFetch([{ body: nf, status: 400 }]).fn).mediaInsights("m1", "FEED")).rejects.toMatchObject({ kind: "not_found" });
  });

  it("scrubs access_token from text", () => {
    expect(scrubSecrets("GET https://x/me?fields=a&access_token=IGAA123abc&b=1 failed")).toBe("GET https://x/me?fields=a&access_token=[redacted]&b=1 failed");
    expect(scrubSecrets("url?access_token=SECRET")).toBe("url?access_token=[redacted]");
  });

  it("never carries the token in error messages (network error and API error)", async () => {
    const net = (async (u: RequestInfo | URL) => {
      throw new TypeError(`fetch failed for ${String(u)}`);
    }) as typeof fetch;
    const e1 = await new RealInstagramClient("SECRETTOK", net).me().catch((x) => x);
    expect(e1.message).not.toContain("SECRETTOK");
    const body = { error: { message: "bad request access_token=SECRETTOK", code: 1 } };
    const e2 = await new RealInstagramClient("SECRETTOK", mockFetch([{ body, status: 400 }]).fn).me().catch((x) => x);
    expect(e2.message).not.toContain("SECRETTOK");
  });

  it("mediaComments requests one page and maps fields", async () => {
    const { fn, urls } = mockFetch([{ body: commentsFx }]);
    const r = await new RealInstagramClient("TOK", fn).mediaComments("123");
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
    const r = await new RealInstagramClient("TOK", mockFetch([{ body }]).fn).mediaComments("123");
    expect(r.data.map((c) => c.id)).toEqual(["c1", "c3"]);
  });

  it("mediaComments maps Graph error 10 to a permission error", async () => {
    const { fn } = mockFetch([{ body: err10Comments, status: 400 }]);
    const e = await new RealInstagramClient("TOK", fn).mediaComments("123").catch((x) => x);
    expect(e).toBeInstanceOf(IgError);
    expect(e.kind).toBe("permission");
  });
});
