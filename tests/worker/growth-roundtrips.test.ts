import { env as baseEnv } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { loadGrowth } from "../../src/worker/growth";
import { countingDb } from "./countingDb";

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const NOW = Math.floor(1_800_050_000_000 / HOUR) * HOUR + 30 * MIN;
const db = baseEnv.DB;
const RANGES = ["week", "month", "3months", "all"];

async function seed(days: number) {
  await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at, time_zone) VALUES (1, 'u', 'creator', 0, 'America/Toronto')").run();
  const last = Math.floor(NOW / HOUR) * HOUR;
  const first = last - days * DAY;
  const stmts: D1PreparedStatement[] = [];
  for (let h = first; h <= last; h += HOUR) {
    const f = Math.round(50 + ((h - first) / DAY) * 2 + (h % (3 * HOUR) === 0 ? 1 : 0));
    stmts.push(db.prepare("INSERT INTO follower_hour (account_id, hour, followers, source) VALUES (1, ?, ?, ?)").bind(h, f, h < first + 3 * DAY ? "rebuilt" : "recorded"));
  }
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  const postTimes = [NOW - 2 * DAY, NOW - 10 * DAY, NOW - 20 * DAY, NOW - 6 * HOUR];
  for (const [i, t] of postTimes.entries()) {
    await db
      .prepare("INSERT INTO media (id, account_id, media_product_type, caption, posted_at, detected_at, status) VALUES (?, 1, ?, 'c', ?, ?, 'complete')")
      .bind(`p${i}`, i % 2 ? "FEED" : "REELS", t, t)
      .run();
    for (const [dt, f] of [[-10 * MIN, 100 + i], [48 * HOUR - 5 * MIN, 130 + i * 3]]) {
      const at = t + dt;
      await db
        .prepare("INSERT INTO account_profile_snapshot (account_id, captured_at, capture_minute, followers_count) VALUES (1, ?, ?, ?)")
        .bind(at, Math.floor(at / MIN), f)
        .run();
    }
  }
}

beforeEach(async () => {
  for (const t of ["follower_hour", "account_profile_snapshot", "media", "account"]) await db.prepare(`DELETE FROM ${t}`).run();
});

describe("loadGrowth", () => {
  describe("response unchanged", () => {
    for (const range of RANGES) {
      it(`${range} with 40 days of hours and 4 posts`, async () => {
        await seed(40);
        expect(await loadGrowth(db, range, null, NOW)).toMatchSnapshot();
      });
    }
    it("falls back when the requested range is not enabled yet", async () => {
      await seed(8);
      const r = await loadGrowth(db, "3months", null, NOW);
      expect(r.range).toBe("week");
      expect(r).toMatchSnapshot();
    });
    it("no account", async () => {
      expect(await loadGrowth(db, "week", "America/Toronto", NOW)).toMatchSnapshot();
    });
    it("account without follower hours", async () => {
      await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, 'u', 'creator', 0)").run();
      expect(await loadGrowth(db, "month", null, NOW)).toMatchSnapshot();
    });
  });

  describe("at most 2 round trips", () => {
    for (const range of RANGES) {
      it(`${range}`, async () => {
        await seed(40);
        const c = countingDb(db);
        await loadGrowth(c.db, range, null, NOW);
        expect(c.stats.count).toBeLessThanOrEqual(2);
      });
    }
    it("fallback range", async () => {
      await seed(8);
      const c = countingDb(db);
      await loadGrowth(c.db, "3months", null, NOW);
      expect(c.stats.count).toBeLessThanOrEqual(2);
    });
    it("no account or no hours", async () => {
      const c = countingDb(db);
      await loadGrowth(c.db, "week", null, NOW);
      expect(c.stats.count).toBeLessThanOrEqual(2);
    });
  });
});
