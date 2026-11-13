import { env as baseEnv } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet, type JWTVerifyGetKey } from "jose";
import { describe, expect, it } from "vitest";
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
