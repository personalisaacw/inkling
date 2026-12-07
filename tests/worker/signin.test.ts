import { env as baseEnv } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet, type JWTVerifyGetKey } from "jose";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/worker/api";
import { safeNext } from "../../src/worker/signin";
import type { Env } from "../../src/worker/env";
import { brand } from "../../src/brand/brand";

const TEAM = "https://team.cloudflareaccess.com";
const AUD = "aud-123";

async function setup() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  const getKey = createLocalJWKSet({ keys: [jwk] });
  const sign = (aud = AUD) =>
    new SignJWT({ email: "me@example.com" })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setAudience(aud)
      .setIssuer(TEAM)
      .setExpirationTime("5m")
      .sign(privateKey);
  return { getKey, sign };
}

const call = (path: string, env: Partial<Env>, getKey?: JWTVerifyGetKey, headers: Record<string, string> = {}) =>
  createApp({ getKey }).request(path, { headers, redirect: "manual" }, {
    ...(baseEnv as Env),
    DEMO_MODE: undefined,
    ...env,
  });

const configured = { CF_ACCESS_AUD: AUD, CF_ACCESS_TEAM_DOMAIN: TEAM };

describe("safeNext", () => {
  it("keeps same-origin paths", () => {
    expect(safeNext("/posts/1?x=2")).toBe("/posts/1?x=2");
    expect(safeNext("/")).toBe("/");
    expect(safeNext("/%2F%2Fevil.com")).toBe("/%2F%2Fevil.com");
  });
  it("falls back to / for anything else", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "", undefined, null, "posts"]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});

describe("GET /signin", () => {
  it("redirects to a safe next with a valid JWT", async () => {
    const { getKey, sign } = await setup();
    const h = { "Cf-Access-Jwt-Assertion": await sign() };
    const ok = await call("/signin?next=/posts/1", configured, getKey, h);
    expect(ok.status).toBe(302);
    expect(ok.headers.get("Location")).toBe("/posts/1");
    expect(ok.headers.get("Cache-Control")).toBe("no-store");
    const evil = await call("/signin?next=//evil.com", configured, getKey, h);
    expect(evil.status).toBe(302);
    expect(evil.headers.get("Location")).toBe("/");
    const enc = await call("/signin?next=%2F%252F%252Fevil.com", configured, getKey, h);
    expect(enc.headers.get("Location")).toBe("/%2F%2Fevil.com");
  });

  it("401 HTML with a retry link without a JWT", async () => {
    const { getKey } = await setup();
    const res = await call("/signin?next=/posts/1", configured, getKey);
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.text();
    expect(body).toContain("<!doctype html>");
    expect(body).toContain(`<title>Sign in · ${brand.name}</title>`);
    expect(body).toContain("We couldn't confirm your sign-in.");
    expect(body).toContain('href="/signin?next=%2Fposts%2F1"');
  });

  it("the retry link carries the safe next only", async () => {
    const { getKey } = await setup();
    const body = await (await call("/signin?next=//evil.com", configured, getKey)).text();
    expect(body).toContain('href="/signin?next=%2F"');
    expect(body).not.toContain("evil");
  });

  it("401 for wrong audience", async () => {
    const { getKey, sign } = await setup();
    const res = await call("/signin", configured, getKey, { "Cf-Access-Jwt-Assertion": await sign("other") });
    expect(res.status).toBe(401);
  });

  it("strips CR/LF and encodes non-ASCII so the redirect never 500s", async () => {
    const { getKey, sign } = await setup();
    const h = { "Cf-Access-Jwt-Assertion": await sign() };
    const crlf = await call("/signin?next=" + encodeURIComponent("/a\r\nb"), configured, getKey, h);
    expect(crlf.status).toBe(302);
    expect(crlf.headers.get("Location")).toBe("/ab");
    const jp = await call("/signin?next=" + encodeURIComponent("/日本"), configured, getKey, h);
    expect(jp.status).toBe(302);
    expect(jp.headers.get("Location")).toBe("/%E6%97%A5%E6%9C%AC");
    expect(safeNext("/\t/evil.com")).toBe("/");
    expect(safeNext("/a\r\nb")).toBe("/ab");
  });

  it("never emits a protocol-relative Location after normalisation", async () => {
    for (const bad of ["/.//evil.com", "/a/..//evil.com", "/%2e//evil.com"]) {
      expect(safeNext(bad)).toBe("/");
    }
    const { getKey, sign } = await setup();
    const res = await call("/signin?next=/.//evil.com", configured, getKey, { "Cf-Access-Jwt-Assertion": await sign() });
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/");
  });

  it("401 for expired token and wrong issuer", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
    const getKey = createLocalJWKSet({ keys: [jwk] });
    const mk = (iss: string, exp: string | number) =>
      new SignJWT({})
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setAudience(AUD)
        .setIssuer(iss)
        .setExpirationTime(exp)
        .sign(privateKey);
    const expired = await mk(TEAM, Math.floor(Date.now() / 1000) - 3600);
    const badIss = await mk("https://evil.cloudflareaccess.com", "5m");
    expect((await call("/signin", configured, getKey, { "Cf-Access-Jwt-Assertion": expired })).status).toBe(401);
    expect((await call("/signin", configured, getKey, { "Cf-Access-Jwt-Assertion": badIss })).status).toBe(401);
  });

  it("503 when AUD is set but team domain is missing", async () => {
    const { getKey, sign } = await setup();
    const res = await call("/signin", { CF_ACCESS_AUD: AUD }, getKey, { "Cf-Access-Jwt-Assertion": await sign() });
    expect(res.status).toBe(503);
  });

  it("503 without AUD when not demo; 302 in demo", async () => {
    expect((await call("/signin", {})).status).toBe(503);
    const demo = await call("/signin?next=/posts/2", { DEMO_MODE: "true" });
    expect(demo.status).toBe(302);
    expect(demo.headers.get("Location")).toBe("/posts/2");
  });
});
