import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { MiddlewareHandler } from 'hono';
import type { Env } from './env';

export interface AccessAuthOptions {
  /** Injectable key resolver (tests). Defaults to the team's remote JWKS. */
  getKey?: JWTVerifyGetKey;
}

const jwksCache = new Map<string, JWTVerifyGetKey>();

function remoteKeys(issuer: string): JWTVerifyGetKey {
  let k = jwksCache.get(issuer);
  if (!k) {
    k = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    jwksCache.set(issuer, k);
  }
  return k;
}

function issuerOf(team: string): string {
  return team.startsWith('https://') ? team : `https://${team}`;
}

export type AccessResult = 'ok' | 'skip' | 'unauthorized' | 'not_configured';

/** Shared Access check: valid JWT when CF_ACCESS_AUD is set, else only demo/explicit opt-out. */
export async function verifyAccess(
  env: Env,
  token: string | undefined,
  getKey?: JWTVerifyGetKey,
): Promise<AccessResult> {
  if (!env.CF_ACCESS_AUD) {
    if (env.DEMO_MODE === 'true' || env.ALLOW_UNAUTHENTICATED === 'true') return 'skip';
    return 'not_configured';
  }
  if (!token) return 'unauthorized';
  if (!env.CF_ACCESS_TEAM_DOMAIN) return 'not_configured';
  const issuer = issuerOf(env.CF_ACCESS_TEAM_DOMAIN);
  try {
    await jwtVerify(token, getKey ?? remoteKeys(issuer), { audience: env.CF_ACCESS_AUD, issuer });
  } catch {
    return 'unauthorized';
  }
  return 'ok';
}

/** Guards /api/*: valid Cloudflare Access JWT when CF_ACCESS_AUD is set, else only demo/explicit opt-out. */
export function accessAuth(opts: AccessAuthOptions = {}): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const result = await verifyAccess(c.env, c.req.header('Cf-Access-Jwt-Assertion'), opts.getKey);
    if (result === 'not_configured') return c.json({ error: 'access_not_configured' }, 503);
    if (result === 'unauthorized') return c.json({ error: 'unauthorized' }, 401);
    return next();
  };
}
