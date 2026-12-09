import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv, Env } from './env';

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

export interface AccessVerdict {
  result: AccessResult;
  /** Verified identity: JWT `sub`, else `email`; 'local' when auth is skipped; null otherwise. */
  subject: string | null;
}

/** Shared Access check: valid JWT when CF_ACCESS_AUD is set, else only demo/explicit opt-out. */
export async function verifyAccess(
  env: Env,
  token: string | undefined,
  getKey?: JWTVerifyGetKey,
): Promise<AccessVerdict> {
  if (!env.CF_ACCESS_AUD) {
    if (env.DEMO_MODE === 'true' || env.ALLOW_UNAUTHENTICATED === 'true') {
      return { result: 'skip', subject: 'local' };
    }
    return { result: 'not_configured', subject: null };
  }
  if (!token) return { result: 'unauthorized', subject: null };
  if (!env.CF_ACCESS_TEAM_DOMAIN) return { result: 'not_configured', subject: null };
  const issuer = issuerOf(env.CF_ACCESS_TEAM_DOMAIN);
  let payload;
  try {
    ({ payload } = await jwtVerify(token, getKey ?? remoteKeys(issuer), { audience: env.CF_ACCESS_AUD, issuer }));
  } catch {
    return { result: 'unauthorized', subject: null };
  }
  const pick = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null);
  return { result: 'ok', subject: pick(payload.sub) ?? pick(payload.email) };
}

/** Guards /api/*: valid Cloudflare Access JWT when CF_ACCESS_AUD is set, else only demo/explicit opt-out. */
export function accessAuth(opts: AccessAuthOptions = {}): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const { result, subject } = await verifyAccess(c.env, c.req.header('Cf-Access-Jwt-Assertion'), opts.getKey);
    if (result === 'not_configured') return c.json({ error: 'access_not_configured' }, 503);
    if (result === 'unauthorized') return c.json({ error: 'unauthorized' }, 401);
    c.set('subject', subject);
    return next();
  };
}
