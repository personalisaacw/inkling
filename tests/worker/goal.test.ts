import { env as baseEnv } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/worker/api";
import type { Env } from "../../src/worker/env";
import type { GoalMonthResponse, GoalResponse } from "../../src/shared/api-types";

const db = baseEnv.DB;
const demoEnv: Env = { ...(baseEnv as Env), DEMO_MODE: "true" };
const app = createApp();
const get = (path: string, e: Env = demoEnv) => app.request(path, {}, e);
const put = (body: unknown) =>
  app.request("/api/goal", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, demoEnv);
const TORONTO = { target: 3, timeZone: "America/Toronto" };

// Thu 2026-12-10 12:00 Toronto (17:00 UTC)
const NOW = Date.UTC(2026, 11, 10, 17, 0);
// Toronto is UTC-5 in December
const toronto = (month: number, day: number, h: number) => Date.UTC(2026, month - 1, day, h + 5, 0);

async function addAccount(createdAt = Date.UTC(2026, 10, 1)) {
  await db
    .prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, 'u', 'creator', ?)")
    .bind(createdAt)
    .run();
}
async function addPost(id: string, postedAt: number) {
  await db
    .prepare(
      "INSERT INTO media (id, account_id, media_product_type, caption, posted_at, detected_at, status) VALUES (?, 1, 'REELS', 'cap', ?, ?, 'tracking')",
    )
    .bind(id, postedAt, postedAt)
    .run();
}
const goalRows = async () =>
  (await db.prepare("SELECT effective_week, target FROM weekly_goal ORDER BY effective_week").all<{ effective_week: string; target: number }>())
    .results.map((r) => [r.effective_week, r.target]);

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  for (const t of ["weekly_goal", "media_comment", "media_snapshot", "account_snapshot", "account_profile_snapshot", "capture_gap", "media", "demo_media", "account"]) {
    await db.prepare(`DELETE FROM ${t}`).run();
  }
});
afterEach(() => vi.useRealTimers());

describe("schema", () => {
  it("has weekly_goal and account.time_zone", async () => {
    const { results } = await db.prepare("PRAGMA table_info(weekly_goal)").all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(["account_id", "effective_week", "target", "set_at"]);
    const cols = (await db.prepare("PRAGMA table_info(account)").all<{ name: string }>()).results.map((r) => r.name);
    expect(cols).toContain("time_zone");
  });
});

describe("GET /api/goal with no goal", () => {
  it("returns no_goal for the current week", async () => {
    await addAccount();
    const b = (await (await get("/api/goal?tz=America/Toronto")).json()) as GoalResponse;
    expect(b.target).toBeNull();
    expect(b.pending).toBeNull();
    expect(b.timeZone).toBeNull();
    expect(b.week.status).toBe("no_goal");
    expect(b.week.start).toBe("2026-12-07");
    expect(b.week.days).toHaveLength(7);
  });

  it("buckets posts by local day", async () => {
    await addAccount();
    await addPost("a", toronto(12, 8, 15));
    await addPost("b", toronto(12, 8, 18));
    const b = (await (await get("/api/goal?tz=America/Toronto")).json()) as GoalResponse;
    expect(b.week.total).toBe(2);
    expect(b.week.days[1].count).toBe(2);
  });

  it("buckets in UTC when no zone is saved and tz is missing or invalid", async () => {
    await addAccount();
    // 2026-12-08 02:00 UTC is still Mon 7 Dec in Toronto but Tue 8 Dec in UTC.
    await addPost("a", Date.UTC(2026, 11, 8, 2, 0));
    for (const path of ["/api/goal", "/api/goal?tz=Not/AZone"]) {
      const b = (await (await get(path)).json()) as GoalResponse;
      expect(b.week.days[1].count, path).toBe(1);
      expect(b.week.days[0].count, path).toBe(0);
    }
  });

  it("works with no account row", async () => {
    const res = await get("/api/goal");
    expect(res.status).toBe(200);
    expect(((await res.json()) as GoalResponse).week.status).toBe("not_tracked");
  });
});

describe("PUT /api/goal", () => {
  beforeEach(async () => {
    await addAccount();
  });

  it("first save writes the current week and the zone", async () => {
    const res = await put(TORONTO);
    expect(res.status).toBe(200);
    const b = (await res.json()) as GoalResponse;
    expect(b.target).toBe(3);
    expect(b.timeZone).toBe("America/Toronto");
    expect(await goalRows()).toEqual([["2026-12-07", 3]]);
    const a = await db.prepare("SELECT time_zone FROM account").first<{ time_zone: string }>();
    expect(a?.time_zone).toBe("America/Toronto");
  });

  it("second save is pending from next week, and reverting removes it", async () => {
    await put(TORONTO);
    const b = (await (await put({ ...TORONTO, target: 4 })).json()) as GoalResponse;
    expect(await goalRows()).toEqual([["2026-12-07", 3], ["2026-12-14", 4]]);
    expect(b.target).toBe(3);
    expect(b.pending).toEqual({ target: 4, from: "2026-12-14" });
    const r = (await (await put(TORONTO)).json()) as GoalResponse;
    expect(await goalRows()).toEqual([["2026-12-07", 3]]);
    expect(r.pending).toBeNull();
  });

  it.each([0, 22, 2.5, "3", undefined])("rejects target %s", async (target) => {
    const res = await put({ target, timeZone: "America/Toronto" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_target" });
  });

  it("rejects a bad zone", async () => {
    const res = await put({ target: 3, timeZone: "Mars/Olympus" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_time_zone" });
  });

  it("409 with no account row", async () => {
    await db.prepare("DELETE FROM account").run();
    const res = await put(TORONTO);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "no_account" });
  });

  it("the saved zone wins over the tz param", async () => {
    await put(TORONTO);
    const b = (await (await get("/api/goal?tz=Pacific/Auckland")).json()) as GoalResponse;
    expect(b.week.start).toBe("2026-12-07");
    expect(b.timeZone).toBe("America/Toronto");
  });
});

describe("GET /api/goal/month", () => {
  beforeEach(async () => {
    await addAccount();
  });

  it("returns every week overlapping the month", async () => {
    const b = (await (await get("/api/goal/month?m=2026-11&tz=America/Toronto")).json()) as GoalMonthResponse;
    expect(b.month).toBe("2026-11");
    expect(b.weeks).toHaveLength(6);
    expect(b.weeks[0].start).toBe("2026-10-26");
  });

  it.each(["2026-13", "abc", "2026-1"])("400 for m=%s", async (m) => {
    const res = await get(`/api/goal/month?m=${m}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_month" });
  });

  it("defaults to the current month", async () => {
    const b = (await (await get("/api/goal/month?tz=America/Toronto")).json()) as GoalMonthResponse;
    expect(b.month).toBe("2026-12");
    expect(b.next).toBeNull();
  });
});

describe("access", () => {
  it("rejects /api/goal like other routes without Access configured", async () => {
    const e: Env = { ...(baseEnv as Env), DEMO_MODE: undefined, ALLOW_UNAUTHENTICATED: undefined };
    const goal = await get("/api/goal", e);
    const posts = await get("/api/posts", e);
    expect(goal.status).toBe(posts.status);
    expect(goal.status).toBe(503);
  });
});
