import { describe, expect, it } from "vitest";
import type { Env } from "../../src/worker/env";
import { getAccessToken, tokenHash } from "../../src/worker/token";

const envWith = (over: Partial<Env> = {}): Env => ({ DEMO_MODE: "false", ...over }) as Env;

describe("getAccessToken", () => {
  it("returns the IG_ACCESS_TOKEN secret", () => {
    expect(getAccessToken(envWith({ IG_ACCESS_TOKEN: "EAAx" }))).toBe("EAAx");
  });

  it("throws a token IgError with setup advice when the secret is missing", () => {
    let err: any;
    try {
      getAccessToken(envWith());
    } catch (e) {
      err = e;
    }
    expect(err).toMatchObject({
      name: "IgError",
      kind: "token",
      message: "No Instagram access token configured. Run `npx wrangler secret put IG_ACCESS_TOKEN`.",
    });
  });

  it("trims surrounding whitespace", () => {
    expect(getAccessToken(envWith({ IG_ACCESS_TOKEN: "  EAAx \n" }))).toBe("EAAx");
  });

  it("treats a whitespace-only secret as missing", () => {
    expect(() => getAccessToken(envWith({ IG_ACCESS_TOKEN: "   " }))).toThrow(/No Instagram access token/);
  });

  it("treats an empty secret as missing", () => {
    expect(() => getAccessToken(envWith({ IG_ACCESS_TOKEN: "" }))).toThrow(/No Instagram access token/);
  });
});

describe("tokenHash", () => {
  it("is a 64-character hex string that differs per token", async () => {
    const a = await tokenHash("a");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(await tokenHash("b"));
  });
});
