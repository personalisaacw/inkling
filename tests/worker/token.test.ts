import { env as baseEnv } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { IgError, type InstagramClient } from "../../src/worker/ig/client";
import type { Env } from "../../src/worker/env";
import { decryptToken, encryptToken, getAccessToken, maybeRefreshToken } from "../../src/worker/token";

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
const b64Key = (fill: number) => btoa(String.fromCharCode(...new Uint8Array(32).fill(fill)));
const KEY = b64Key(1);
const db = baseEnv.DB;

const mkEnv = (over: Partial<Env> = {}): Env => ({ ...(baseEnv as Env), TOKEN_ENC_KEY: KEY, ...over });

function stubClient(calls: { n: number }, fail = false): InstagramClient {
  return {
    refreshToken: async () => {
      calls.n++;
      if (fail) throw new IgError("token", "boom");
      return { accessToken: "NEWTOKEN", expiresAt: NOW + 60 * DAY };
    },
  } as unknown as InstagramClient;
}

async function seed(expiresAt: number | null, checkedAt: number | null = null, tokenEnc: string | null = null) {
  await db
    .prepare("INSERT INTO account (id, token_enc, token_expires_at, token_checked_at, created_at) VALUES (1, ?, ?, ?, 0)")
    .bind(tokenEnc, expiresAt, checkedAt)
    .run();
}
const row = () => db.prepare("SELECT * FROM account WHERE id=1").first<any>();

beforeEach(async () => {
  await db.prepare("DELETE FROM account").run();
});

describe("encrypt/decrypt", () => {
  it("round-trips and uses random iv", async () => {
    const a = await encryptToken("secret", KEY);
    const b = await encryptToken("secret", KEY);
    expect(a).not.toBe(b);
    expect(a).not.toContain("secret");
    expect(await decryptToken(a, KEY)).toBe("secret");
  });
  it("throws with wrong key", async () => {
    const a = await encryptToken("secret", KEY);
    await expect(decryptToken(a, b64Key(2))).rejects.toThrow();
  });
});

describe("getAccessToken", () => {
  it("prefers stored token", async () => {
    await seed(null, null, await encryptToken("stored", KEY));
    expect(await getAccessToken(mkEnv({ IG_ACCESS_TOKEN: "envtok" }), db)).toBe("stored");
  });
  it("falls back to env token (no row, or row without token)", async () => {
    expect(await getAccessToken(mkEnv({ IG_ACCESS_TOKEN: "envtok" }), db)).toBe("envtok");
    await seed(null);
    expect(await getAccessToken(mkEnv({ IG_ACCESS_TOKEN: "envtok" }), db)).toBe("envtok");
  });
  it("throws token IgError when neither", async () => {
    await expect(getAccessToken(mkEnv(), db)).rejects.toMatchObject({ kind: "token" });
  });
  it("throws token IgError when stored but key missing", async () => {
    await seed(null, null, await encryptToken("stored", KEY));
    await expect(getAccessToken(mkEnv({ TOKEN_ENC_KEY: undefined }), db)).rejects.toMatchObject({ kind: "token" });
  });
});

describe("maybeRefreshToken", () => {
  it("refreshes when expiry in 5 days", async () => {
    await seed(NOW + 5 * DAY);
    const calls = { n: 0 };
    expect(await maybeRefreshToken(mkEnv(), db, stubClient(calls), NOW)).toBe("refreshed");
    const r = await row();
    expect(calls.n).toBe(1);
    expect(r.token_expires_at).toBe(NOW + 60 * DAY);
    expect(r.token_checked_at).toBe(NOW);
    expect(await decryptToken(r.token_enc, KEY)).toBe("NEWTOKEN");
  });
  it("refreshes when expiry null", async () => {
    await seed(null);
    expect(await maybeRefreshToken(mkEnv(), db, stubClient({ n: 0 }), NOW)).toBe("refreshed");
  });
  it("not_needed at 30 days, records check", async () => {
    await seed(NOW + 30 * DAY);
    const calls = { n: 0 };
    expect(await maybeRefreshToken(mkEnv(), db, stubClient(calls), NOW)).toBe("not_needed");
    expect(calls.n).toBe(0);
    expect((await row()).token_checked_at).toBe(NOW);
  });
  it("skipped when checked <24h ago", async () => {
    await seed(NOW + 1 * DAY, NOW - (23 * DAY) / 24);
    const calls = { n: 0 };
    expect(await maybeRefreshToken(mkEnv(), db, stubClient(calls), NOW)).toBe("skipped");
    expect(calls.n).toBe(0);
  });
  it("skipped in demo mode, without key, or without account", async () => {
    const calls = { n: 0 };
    expect(await maybeRefreshToken(mkEnv(), db, stubClient(calls), NOW)).toBe("skipped");
    await seed(NOW + DAY);
    expect(await maybeRefreshToken(mkEnv({ DEMO_MODE: "true" }), db, stubClient(calls), NOW)).toBe("skipped");
    expect(await maybeRefreshToken(mkEnv({ TOKEN_ENC_KEY: undefined }), db, stubClient(calls), NOW)).toBe("skipped");
    expect(calls.n).toBe(0);
  });
  it("records check then propagates error", async () => {
    await seed(NOW + DAY);
    await expect(maybeRefreshToken(mkEnv(), db, stubClient({ n: 0 }, true), NOW)).rejects.toMatchObject({ kind: "token" });
    expect((await row()).token_checked_at).toBe(NOW);
  });
});
