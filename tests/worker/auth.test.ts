import { env as baseEnv } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet, type JWTVerifyGetKey } from "jose";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/worker/api";
import type { Env } from "../../src/worker/env";

const TEAM = "https://team.cloudflareaccess.com";
const AUD = "aud-123";

async function setup() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  const getKey = createLocalJWKSet({ keys: [jwk] });
  const sign = (aud = AUD, iss = TEAM) =>
    new SignJWT({ email: "me@example.com" })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setAudience(aud)
      .setIssuer(iss)
      .setExpirationTime("5m")
      .sign(privateKey);
  return { getKey, sign };
}

const call = (env: Partial<Env>, getKey?: JWTVerifyGetKey, headers: Record<string, string> = {}) =>
  createApp({ getKey }).request("/api/health", { headers }, {
    ...(baseEnv as Env),
    DEMO_MODE: undefined,
    ...env,
  });

describe("access auth", () => {
  it("503 access_not_configured without AUD when not demo", async () => {
    const res = await call({});
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "access_not_configured" });
  });

  it("allows without AUD in demo mode and with ALLOW_UNAUTHENTICATED", async () => {
    expect((await call({ DEMO_MODE: "true" })).status).toBe(200);
    expect((await call({ ALLOW_UNAUTHENTICATED: "true" })).status).toBe(200);
  });

  it("401 with AUD and missing header", async () => {
    const { getKey } = await setup();
    const res = await call({ CF_ACCESS_AUD: AUD, CF_ACCESS_TEAM_DOMAIN: TEAM }, getKey);
    expect(res.status).toBe(401);
  });

  it("200 with a valid JWT", async () => {
    const { getKey, sign } = await setup();
    const res = await call({ CF_ACCESS_AUD: AUD, CF_ACCESS_TEAM_DOMAIN: TEAM }, getKey, {
      "Cf-Access-Jwt-Assertion": await sign(),
    });
    expect(res.status).toBe(200);
  });

  it("401 with wrong audience or issuer", async () => {
    const { getKey, sign } = await setup();
    const e = { CF_ACCESS_AUD: AUD, CF_ACCESS_TEAM_DOMAIN: TEAM };
    expect((await call(e, getKey, { "Cf-Access-Jwt-Assertion": await sign("other") })).status).toBe(401);
    expect(
      (await call(e, getKey, { "Cf-Access-Jwt-Assertion": await sign(AUD, "https://evil.example") })).status,
    ).toBe(401);
  });
});

describe("per-account flags", () => {
  const e = { CF_ACCESS_AUD: AUD, CF_ACCESS_TEAM_DOMAIN: TEAM };
  const signSub = async (privateKey: CryptoKey, sub?: string, email?: string) => {
    const claims: Record<string, string> = {};
    if (email) claims.email = email;
    let jwt = new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setAudience(AUD)
      .setIssuer(TEAM)
      .setExpirationTime("5m");
    if (sub) jwt = jwt.setSubject(sub);
    return jwt.sign(privateKey);
  };
  const req = (
    getKey: JWTVerifyGetKey | undefined,
    env: Partial<Env>,
    path: string,
    method: string,
    headers: Record<string, string> = {},
  ) =>
    createApp({ getKey }).request(path, { method, headers }, { ...(baseEnv as Env), DEMO_MODE: undefined, ...env });

  async function keys() {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
    return { getKey: createLocalJWKSet({ keys: [jwk] }), privateKey };
  }

  beforeEach(async () => {
    await baseEnv.DB.prepare("DELETE FROM user_flags").run();
  });

  it("scopes flags to the verified sub", async () => {
    const { getKey, privateKey } = await keys();
    const abc = { "Cf-Access-Jwt-Assertion": await signSub(privateKey, "abc") };
    const xyz = { "Cf-Access-Jwt-Assertion": await signSub(privateKey, "xyz") };
    expect((await req(getKey, e, "/api/me/flags/gap-hint", "PUT", abc)).status).toBe(204);
    expect(await (await req(getKey, e, "/api/me/flags", "GET", abc)).json()).toEqual({ flags: ["gap-hint"] });
    expect(await (await req(getKey, e, "/api/me/flags", "GET", xyz)).json()).toEqual({ flags: [] });
  });

  it("falls back to email when there is no sub", async () => {
    const { getKey, privateKey } = await keys();
    const h = { "Cf-Access-Jwt-Assertion": await signSub(privateKey, undefined, "me@example.com") };
    expect((await req(getKey, e, "/api/me/flags/gap-hint", "PUT", h)).status).toBe(204);
    const row = await baseEnv.DB.prepare("SELECT subject FROM user_flags").first<{ subject: string }>();
    expect(row?.subject).toBe("me@example.com");
  });

  it("rejects unauthenticated, forged and header-only requests", async () => {
    const { getKey } = await keys();
    expect((await req(getKey, e, "/api/me/flags", "GET")).status).toBe(401);
    expect((await req(getKey, e, "/api/me/flags/gap-hint", "PUT", { "Cf-Access-Jwt-Assertion": "x.y.z" })).status).toBe(401);
    expect(
      (await req(getKey, e, "/api/me/flags/gap-hint", "PUT", { "Cf-Access-Authenticated-User-Email": "a@b.c" })).status,
    ).toBe(401);
  });

  it("403 for a verified token with neither sub nor email", async () => {
    const { getKey, privateKey } = await keys();
    const h = { "Cf-Access-Jwt-Assertion": await signSub(privateKey) };
    expect((await req(getKey, e, "/api/me/flags", "GET", h)).status).toBe(403);
    expect((await req(getKey, e, "/api/me/flags/gap-hint", "PUT", h)).status).toBe(403);
  });

  it("uses 'local' when auth is skipped, and PUT is idempotent", async () => {
    for (const env of [{ DEMO_MODE: "true" }, { ALLOW_UNAUTHENTICATED: "true" }]) {
      await baseEnv.DB.prepare("DELETE FROM user_flags").run();
      expect((await req(undefined, env, "/api/me/flags/gap-hint", "PUT")).status).toBe(204);
      expect((await req(undefined, env, "/api/me/flags/gap-hint", "PUT")).status).toBe(204);
      expect(await (await req(undefined, env, "/api/me/flags", "GET")).json()).toEqual({ flags: ["gap-hint"] });
      const { results } = await baseEnv.DB.prepare("SELECT subject FROM user_flags").all<{ subject: string }>();
      expect(results).toEqual([{ subject: "local" }]);
    }
  });

  it("400 on a malformed flag name, accepts the 40-char limit", async () => {
    const env = { DEMO_MODE: "true" };
    expect((await req(undefined, env, "/api/me/flags/Bad_Flag!", "PUT")).status).toBe(400);
    expect((await req(undefined, env, `/api/me/flags/${"a".repeat(41)}`, "PUT")).status).toBe(400);
    expect((await req(undefined, env, `/api/me/flags/${"a".repeat(40)}`, "PUT")).status).toBe(204);
  });

  it("lists flags by set_at ascending", async () => {
    await baseEnv.DB.prepare(
      "INSERT INTO user_flags (subject, flag, set_at) VALUES ('local','zz',1),('local','aa',2)",
    ).run();
    expect(await (await req(undefined, { DEMO_MODE: "true" }, "/api/me/flags", "GET")).json()).toEqual({
      flags: ["zz", "aa"],
    });
  });
});
