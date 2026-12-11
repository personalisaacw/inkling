import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { pacificMidnight, previousPacificMidnight } from "../../src/shared/schedule";
import { HOUR_MS, FOLLOWER_HOURS_SQL, upsertFollowerHour } from "../../src/worker/db";
import { IgError, type InstagramClient } from "../../src/worker/ig/client";
import { REBUILD_DAYS_PER_TICK, REBUILD_MAX_DAYS, rebuildStep } from "../../src/worker/rebuild";

const db = env.DB;
const FIRST = Date.UTC(2026, 11, 1, 18, 0, 0); // a recorded hour, Pacific 10:00 on 1 Dec 2026
const NOW = FIRST + 10 * 86_400_000;

type Fu = (start: number, end: number, call: number) => { follows: number | null; unfollows: number | null };
function stub(fu: Fu | Error) {
  const calls: [number, number][] = [];
  const client = {
    followsAndUnfollows: async (s: number, e: number) => {
      calls.push([s, e]);
      if (fu instanceof Error) throw fu;
      return { data: fu(s, e, calls.length), raw: {}, usagePct: 1 };
    },
  } as unknown as InstagramClient;
  return { client, calls };
}
const steady: Fu = () => ({ follows: 5, unfollows: 2 });
const rows = async () =>
  (await db.prepare(FOLLOWER_HOURS_SQL).bind(1, 0).all<{ hour: number; followers: number; source: string }>()).results;
const state = async () => (await db.prepare("SELECT follower_rebuild AS s FROM account WHERE id = 1").first<{ s: string | null }>())!.s;

beforeEach(async () => {
  await db.prepare("DELETE FROM follower_hour").run();
  await db.prepare("DELETE FROM account").run();
  await db.prepare("INSERT INTO account (id, ig_user_id, username, created_at) VALUES (1, 'u', 'u', 0)").run();
  await upsertFollowerHour(db, 1, Math.floor(FIRST / HOUR_MS) * HOUR_MS, 1000, "recorded");
});

describe("rebuildStep", () => {
  it("skips under 100 followers without calling Meta", async () => {
    const { client, calls } = stub(steady);
    expect(await rebuildStep(db, client, 1, 58, NOW)).toBe("skipped");
    expect(calls).toHaveLength(0);
    expect(await state()).toBeNull();
  });

  it("rebuilds 10 days on the first call, walking back from the day before the first recorded day", async () => {
    const { client, calls } = stub(steady);
    expect(await rebuildStep(db, client, 1, 150, NOW)).toBe("progress");
    expect(calls).toHaveLength(REBUILD_DAYS_PER_TICK);
    const firstDay = pacificMidnight(FIRST);
    expect(calls[0]).toEqual([previousPacificMidnight(firstDay), firstDay]);
    const rebuilt = (await rows()).filter((r) => r.source === "rebuilt");
    // The newest row is the joint (first recorded value at the end of the day before the first recorded day).
    expect(rebuilt.map((r) => r.followers)).toEqual([970, 973, 976, 979, 982, 985, 988, 991, 994, 997, 1000]);
    expect(rebuilt[rebuilt.length - 1]!.hour).toBe(Math.floor((firstDay - 1) / HOUR_MS) * HOUR_MS);
    expect(rebuilt[rebuilt.length - 2]!.hour).toBe(Math.floor((previousPacificMidnight(firstDay) - 1) / HOUR_MS) * HOUR_MS);
    expect(await state()).toMatch(/^running:\d{4}-\d{2}-\d{2}$/);
  });

  it("stores the Pacific date of the oldest rebuilt day", async () => {
    const { client } = stub(steady);
    await rebuildStep(db, client, 1, 150, NOW);
    // Recorded day is 1 Dec (Pacific); ten days walked back are 30 Nov .. 21 Nov.
    expect(await state()).toBe("running:2026-11-21");
  });

  it("continues over later calls to 90 days, then is done and skips", async () => {
    const { client } = stub(steady);
    expect(await rebuildStep(db, client, 1, 150, NOW)).toBe("progress");
    for (let i = 0; i < 7; i++) expect(await rebuildStep(db, client, 1, 150, NOW)).toBe("progress");
    expect(await rebuildStep(db, client, 1, 150, NOW)).toBe("done");
    const rebuilt = (await rows()).filter((r) => r.source === "rebuilt");
    expect(rebuilt).toHaveLength(REBUILD_MAX_DAYS + 1);
    expect(rebuilt[0]!.followers).toBe(1000 - 3 * REBUILD_MAX_DAYS);
    expect(await state()).toBe("done");
    expect(await rebuildStep(db, client, 1, 150, NOW)).toBe("skipped");
  });

  it("unsupported_metric and permission on the first call make it unavailable with no rows", async () => {
    for (const kind of ["unsupported_metric", "permission"] as const) {
      await db.prepare("UPDATE account SET follower_rebuild = NULL").run();
      const { client } = stub(new IgError(kind, "nope", 100));
      expect(await rebuildStep(db, client, 1, 150, NOW)).toBe("unavailable");
      expect(await state()).toBe("unavailable");
      expect((await rows()).filter((r) => r.source === "rebuilt")).toHaveLength(0);
    }
  });

  it("nulls on the first day make it unavailable", async () => {
    const { client } = stub(() => ({ follows: null, unfollows: null }));
    expect(await rebuildStep(db, client, 1, 150, NOW)).toBe("unavailable");
    expect(await state()).toBe("unavailable");
    expect((await rows()).filter((r) => r.source === "rebuilt")).toHaveLength(0);
  });

  it("nulls on day 4 end the job as done with 3 rows", async () => {
    const { client } = stub((_s, _e, n) => (n === 4 ? { follows: null, unfollows: null } : { follows: 5, unfollows: 2 }));
    expect(await rebuildStep(db, client, 1, 150, NOW)).toBe("done");
    expect((await rows()).filter((r) => r.source === "rebuilt")).toHaveLength(4); // 3 days + the joint
    expect(await state()).toBe("done");
  });

  it("rethrows other errors and leaves the state unchanged", async () => {
    const { client } = stub(new IgError("rate_limit", "slow down", 4));
    await expect(rebuildStep(db, client, 1, 150, NOW)).rejects.toBeInstanceOf(IgError);
    expect(await state()).toBeNull();
    expect(await rows()).toHaveLength(1);
  });

  it("keeps progress when an error comes after some days", async () => {
    const { client } = stub((_s, _e, n) => {
      if (n === 4) throw new IgError("rate_limit", "slow down", 4);
      return { follows: 5, unfollows: 2 };
    });
    await expect(rebuildStep(db, client, 1, 150, NOW)).rejects.toBeInstanceOf(IgError);
    expect(await state()).toBe("running:2026-11-28");
    const ok = stub(steady);
    await rebuildStep(db, ok.client, 1, 150, NOW);
    const rebuilt = (await rows()).filter((r) => r.source === "rebuilt");
    expect(rebuilt).toHaveLength(14);
    expect(rebuilt[rebuilt.length - 1]!.followers).toBe(1000);
    expect(rebuilt[rebuilt.length - 2]!.followers).toBe(997);
  });

  it("a rebuilt row never overwrites a recorded hour", async () => {
    const firstDay = pacificMidnight(FIRST);
    const target = Math.floor((previousPacificMidnight(firstDay) - 1) / HOUR_MS) * HOUR_MS;
    await upsertFollowerHour(db, 1, target, 4242, "recorded");
    const { client } = stub(steady);
    await rebuildStep(db, client, 1, 150, NOW);
    const hit = (await rows()).find((r) => r.hour === target)!;
    expect(hit).toMatchObject({ followers: 4242, source: "recorded" });
  });
});
