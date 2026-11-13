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

/** Guards /api/*: valid Cloudflare Access JWT when CF_ACCESS_AUD is set, else only demo/explicit opt-out. */
export function accessAuth(opts: AccessAuthOptions = {}): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const env = c.env;
    if (!env.CF_ACCESS_AUD) {
      if (env.DEMO_MODE === 'true' || env.ALLOW_UNAUTHENTICATED === 'true') return next();
      return c.json({ error: 'access_not_configured' }, 503);
    }
    const token = c.req.header('Cf-Access-Jwt-Assertion');
    if (!token) return c.json({ error: 'unauthorized' }, 401);
    if (!env.CF_ACCESS_TEAM_DOMAIN) return c.json({ error: 'access_not_configured' }, 503);
    const issuer = issuerOf(env.CF_ACCESS_TEAM_DOMAIN);
    try {
      await jwtVerify(token, opts.getKey ?? remoteKeys(issuer), { audience: env.CF_ACCESS_AUD, issuer });
    } catch {
      return c.json({ error: 'unauthorized' }, 401);
    }
    return next();
  };
}
