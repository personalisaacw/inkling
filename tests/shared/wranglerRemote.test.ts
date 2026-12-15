import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PLACEHOLDER, exitCodeOf, wranglerBin, fillConfig, resolveDatabaseId } from "../../scripts/wrangler-remote-lib";

const ID = "11111111-2222-4333-8444-555555555555";
const config = readFileSync(path.resolve(import.meta.dirname, "../../wrangler.jsonc"), "utf8");

describe("resolveDatabaseId", () => {
  it("reads the id from .env text", () => {
    expect(resolveDatabaseId({}, `D1_DATABASE_ID=${ID}`)).toEqual({ ok: true, id: ID });
  });
  it("the environment wins over .env", () => {
    const other = "11111111-1111-4111-8111-111111111111";
    expect(resolveDatabaseId({ D1_DATABASE_ID: other }, `D1_DATABASE_ID=${ID}`)).toEqual({ ok: true, id: other });
  });
  it("trims a quoted value with a trailing space", () => {
    expect(resolveDatabaseId({}, `D1_DATABASE_ID="${ID}" `)).toEqual({ ok: true, id: ID });
    expect(resolveDatabaseId({ D1_DATABASE_ID: ` ${ID} ` }, null)).toEqual({ ok: true, id: ID });
  });
  it("is case-insensitive about hex digits", () => {
    expect(resolveDatabaseId({}, `D1_DATABASE_ID=${ID.toUpperCase()}`).ok).toBe(true);
  });
  it("fails when missing, naming .env and the key", () => {
    for (const text of [null, "", "OTHER=1"]) {
      const r = resolveDatabaseId({}, text);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.message).toContain(".env");
        expect(r.message).toContain("D1_DATABASE_ID");
      }
    }
  });
  it("fails on the placeholder and on non-UUIDs", () => {
    expect(resolveDatabaseId({}, `D1_DATABASE_ID=${PLACEHOLDER}`).ok).toBe(false);
    expect(resolveDatabaseId({}, "D1_DATABASE_ID=not-a-uuid").ok).toBe(false);
  });
});

describe("fillConfig", () => {
  it("replaces the one placeholder and keeps every comment line", () => {
    const r = fillConfig(config, ID);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.text).toContain(ID);
    expect(r.text).not.toContain(PLACEHOLDER);
    const comments = (t: string) => t.split("\n").filter((l) => l.trim().startsWith("//"));
    expect(comments(r.text)).toEqual(comments(config));
  });
  it("fails on zero or several placeholders", () => {
    expect(fillConfig("{}", ID).ok).toBe(false);
    expect(fillConfig(`${PLACEHOLDER} ${PLACEHOLDER}`, ID).ok).toBe(false);
  });
});

describe("wranglerBin", () => {
  it("resolves to an existing wrangler.js entry", () => {
    const bin = wranglerBin();
    expect(bin.endsWith("wrangler.js")).toBe(true);
    expect(existsSync(bin)).toBe(true);
  });
});

describe("exitCodeOf", () => {
  it("passes the code through and maps a signal to 1", () => {
    expect(exitCodeOf(0)).toBe(0);
    expect(exitCodeOf(2)).toBe(2);
    expect(exitCodeOf(null)).toBe(1);
  });
});
