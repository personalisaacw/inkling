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
      "media_comment",
    ]) {
      expect(names).toContain(t);
    }
  });

  it("has the comments columns on media", async () => {
    const { results } = await env.DB.prepare("PRAGMA table_info(media)").all<{ name: string }>();
    const cols = results.map((r) => r.name);
    expect(cols).toContain("comments_fetched_at");
    expect(cols).toContain("comments_error");
  });
});

describe("schema: back-off", () => {
  it("has the back-off columns on account", async () => {
    const { results } = await env.DB.prepare("PRAGMA table_info(account)").all<{ name: string }>();
    const cols = results.map((r) => r.name);
    expect(cols).toContain("backoff_until");
    expect(cols).toContain("backoff_step");
    expect(cols).toContain("fail_streak");
    expect(cols).toContain("views_breakdown");
  });
});
