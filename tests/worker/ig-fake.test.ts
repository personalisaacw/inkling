import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { demoComments, demoFollowers, demoMediaTotals } from "../../src/shared/demoCurves";
import { pacificMidnight } from "../../src/shared/schedule";
import { FakeInstagramClient } from "../../src/worker/ig/fake";

const NOW = 1_800_000_000_000;

beforeEach(async () => {
  await env.DB.exec("DELETE FROM demo_media");
  const ins = env.DB.prepare("INSERT INTO demo_media (id, posted_at, seed, media_product_type, caption) VALUES (?,?,?,?,?)");
  await env.DB.batch([
    ins.bind("a", NOW - 120 * 60_000, 3, "REELS", "older"),
    ins.bind("b", NOW - 10 * 60_000, 4, "FEED", "newer"),
    ins.bind("future", NOW + 60_000, 5, "FEED", null),
  ]);
});

describe("FakeInstagramClient", () => {
  const mk = () => new FakeInstagramClient(env.DB, () => NOW);

  it("me", async () => {
    const r = await mk().me();
    expect(r.data).toMatchObject({ id: "demo-ig-user", username: "demo_creator", mediaCount: 3 });
    expect(r.data.followersCount).toBeGreaterThan(10000);
    // posted_at comes from demo_media, future posts excluded
    expect(r.data.followersCount).toBe(demoFollowers(NOW, [NOW - 120 * 60_000, NOW - 10 * 60_000]));
    expect(r.data.followersCount).toBeGreaterThan(demoFollowers(NOW, []));
    expect(r.usagePct).toBe(5);
  });

  it("recentMedia newest first, ignores future", async () => {
    const r = await mk().recentMedia(10);
    expect(r.data.map((m) => m.id)).toEqual(["b", "a"]);
    expect(r.data[0]!.timestamp).toBe(NOW - 10 * 60_000);
    expect((await mk().recentMedia(1)).data).toHaveLength(1);
  });

  it("mediaInsights uses demo curve", async () => {
    const r = await mk().mediaInsights("b", "FEED");
    expect(r.data).toMatchObject(demoMediaTotals(4, 10));
  });

  it("accountViewsByFollowType refuses a since that is not a Pacific midnight", async () => {
    const r = await mk().accountViewsByFollowType(NOW - 30 * 60_000, NOW);
    expect(r.data).toEqual({ follower: null, nonFollower: null, breakdown: null });
  });

  it("accountViewsByFollowType batches inside a window and reports follow_type", async () => {
    const m = pacificMidnight(NOW);
    const c = mk();
    const at = (min: number) => c.accountViewsByFollowType(m, m + min * 60_000);
    const a = await at(15);
    const b = await at(20);
    const later = await at(30);
    expect(a.data.breakdown).toBe("follow_type");
    expect(b.data).toEqual(a.data);
    expect(later.data).not.toEqual(a.data);
  });

  it("mediaComments uses demo comments with absolute timestamps", async () => {
    const r = await mk().mediaComments("a");
    const expected = demoComments(3, 120);
    expect(r.data.length).toBeGreaterThan(0);
    expect(r.data).toEqual(
      expected.map((c) => ({
        id: c.id,
        text: c.text,
        username: c.username,
        likeCount: c.likeCount,
        timestamp: NOW - 120 * 60_000 + c.ageMin * 60_000,
      })),
    );
  });
});
