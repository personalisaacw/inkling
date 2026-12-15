import { existsSync, readdirSync, readFileSync } from "node:fs";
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
  it("brand.ts, scripts/ and vite.config.ts name no workers.dev host", () => {
    const files = ["src/brand/brand.ts", "vite.config.ts"];
    const walk = (dir: string) => {
      for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(rel);
        else if (/\.(ts|js|mjs|cjs|json)$/.test(e.name)) files.push(rel);
      }
    };
    walk("scripts");
    for (const f of files) expect(read(f), f).not.toContain("workers.dev");
  });
  it("planning docs and research are gone from main", () => {
    const removed = [
      "docs/brand", "docs/redesign", "docs/research", "docs/perf",
      "scripts/perf", "scripts/brand/glass-compare.ts",
      "ig-creator-dashboard-plan.md", "docs/RENAME-HOSTNAME.md",
      "docs/RESUME-AFTER-META-RESTRICTION.md",
      // docs/NEEDS-LIVE-TESTING.md is left out on testing/100-followers, which carries it.
      "docs/UI-PERF-FIXES.md",
    ];
    // docs/superpowers is left out: this cleanup's own untracked spec and plan keep the folder locally.
    for (const p of removed) expect(existsSync(path.join(root, p)), p).toBe(false);
  });
  it("CLAUDE.md names the archive branch", () => {
    expect(read("CLAUDE.md")).toContain("archive/specs-and-plans");
  });
});
