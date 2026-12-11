import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { HOT_QUERIES } from "../../src/worker/db";

const db = env.DB;
// Harmless scans: a constant row, the LIMIT 50 media listing walking the posted_at index, and the
// co-routine "m" that reads back those (at most 50) rows, and the one-row co-routine "l" (newest recent-views row,
// LIMIT 1) whose own snapshot read is an index SEARCH, and a pass over a subquery's already-read rows (the Growth
// follower-hours window query reads follower_hour by a PK-prefix SEARCH, then filters those rows in memory). Any other SCAN is a full table scan.
const ALLOWED = [/^SCAN CONSTANT ROW$/, /^SCAN \w+ USING (COVERING )?INDEX media_posted/, /^SCAN m$/, /^SCAN l$/, /^SCAN \(subquery-\d+\)$/];

describe("hot query plans", () => {
  it("registers the hot queries", () => {
    expect(Object.keys(HOT_QUERIES).length).toBeGreaterThanOrEqual(8);
  });

  for (const [name, q] of Object.entries(HOT_QUERIES ?? {})) {
    it(`${name} never scans a snapshot or gap table`, async () => {
      const { results } = await db
        .prepare(`EXPLAIN QUERY PLAN ${q.sql}`)
        .bind(...q.binds)
        .all<{ detail: string }>();
      const scans = results.map((r) => r.detail).filter((d) => d.startsWith("SCAN") && !ALLOWED.some((a) => a.test(d)));
      expect(scans, results.map((r) => r.detail).join("\n")).toEqual([]);
    });
  }
});
