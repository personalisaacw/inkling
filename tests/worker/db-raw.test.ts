import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { insertAccountSnapshots, insertMediaSnapshot } from "../../src/worker/db";

const db = env.DB;
const raw = { paging: { next: "https://x/y?access_token=SECRET123&after=1" }, note: "see access_token=SECRET123 here" };

beforeEach(async () => {
  for (const t of ["media_snapshot", "account_snapshot", "media", "account"]) await db.prepare(`DELETE FROM ${t}`).run();
  await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, '1', 'u', 0)").run();
  await db.prepare("INSERT INTO media (id, account_id, posted_at, detected_at, status) VALUES ('1', 1, 0, 0, 'tracking')").run();
});

describe("stored raw payloads are scrubbed", () => {
  it("insertMediaSnapshot stores no token text", async () => {
    const d = { views: 1, reach: 1, likes: 1, comments: 1, shares: 1, saved: 1, totalInteractions: 1, follows: 1, profileVisits: 1, skipRate: null, avgWatchMs: null, totalWatchMs: null, reposts: null };
    await insertMediaSnapshot(db, "1", 60_000, 1, d, raw);
    const r = await db.prepare("SELECT raw FROM media_snapshot").first<{ raw: string }>();
    expect(r!.raw).not.toContain("SECRET123");
    expect(r!.raw).toContain("access_token=[redacted]");
  });

  it("insertAccountSnapshots stores no token text", async () => {
    await insertAccountSnapshots(db, 1, 60_000, 0, 60_000, { follower: 1, nonFollower: 2 }, raw);
    const { results } = await db.prepare("SELECT raw FROM account_snapshot").all<{ raw: string }>();
    expect(results).toHaveLength(2);
    for (const r of results) expect(r.raw).not.toContain("SECRET123");
  });
});
