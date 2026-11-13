import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("schema", () => {
  it("creates all tables", async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table'",
    ).all<{ name: string }>();
    const names = results.map((r) => r.name);
    for (const t of [
      "account",
      "media",
      "media_snapshot",
      "account_snapshot",
      "account_profile_snapshot",
      "capture_gap",
      "demo_media",
    ]) {
      expect(names).toContain(t);
    }
  });
});
