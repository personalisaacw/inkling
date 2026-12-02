import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { demoComments, demoMediaTotals } from "../../src/shared/demoCurves";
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
    expect(r.data).toEqual(demoMediaTotals(4, 10));
  });

  it("accountViewsByFollowType", async () => {
    const r = await mk().accountViewsByFollowType(NOW - 30 * 60_000, NOW);
    expect(r.data.follower! + r.data.nonFollower!).toBeGreaterThan(90);
  });

  it("refreshToken returns now+60d", async () => {
    expect((await mk().refreshToken()).expiresAt).toBe(NOW + 60 * 86_400_000);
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
