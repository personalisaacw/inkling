import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PLACEHOLDER } from "../../scripts/wrangler-remote-lib";

const root = path.resolve(import.meta.dirname, "../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("public config", () => {
  it("wrangler.jsonc holds the placeholder as its top-level database_id", () => {
    const stripped = read("wrangler.jsonc")
      .split("\n")
      .filter((l) => !l.trim().startsWith("//"))
      .join("\n");
    const cfg = JSON.parse(stripped);
    expect(cfg.d1_databases[0].database_id).toBe(PLACEHOLDER);
  });
  it(".gitignore lists the generated config and .env", () => {
    const lines = read(".gitignore").split("\n").map((l) => l.trim());
    expect(lines).toContain("wrangler.deploy.jsonc");
    expect(lines).toContain(".env");
  });
  it(".env.example has both keys", () => {
    expect(existsSync(path.join(root, ".env.example"))).toBe(true);
    const text = read(".env.example");
    expect(text).toMatch(/^D1_DATABASE_ID=/m);
    expect(text).toMatch(/^SITE_URL=/m);
  });
});
