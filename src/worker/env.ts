export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  DEMO_MODE?: string;
  IG_ACCESS_TOKEN?: string;
  /** Ignored since the move to Unified login; kept so existing deployments still type-check. */
  TOKEN_ENC_KEY?: string;
  IG_USER_ID?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  ALLOW_UNAUTHENTICATED?: string;
}

/** Hono app typing: bindings plus the verified subject set by the access middleware. */
export interface AppEnv {
  Bindings: Env;
  Variables: { subject: string | null };
}
