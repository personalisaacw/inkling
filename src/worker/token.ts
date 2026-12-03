import type { Env } from './env';
import { IgError } from './ig/client';

/** SHA-256 of a token as lowercase hex, for detecting a changed secret without storing it. */
export async function tokenHash(token: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function getAccessToken(env: Env): string {
  const token = env.IG_ACCESS_TOKEN?.trim();
  if (token) return token;
  throw new IgError('token', 'No Instagram access token configured. Run `npx wrangler secret put IG_ACCESS_TOKEN`.');
}
