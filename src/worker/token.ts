import type { Env } from './env';
import { IgError, type InstagramClient } from './ig/client';

const DAY_MS = 86_400_000;
const REFRESH_WINDOW_MS = 10 * DAY_MS;
const CHECK_INTERVAL_MS = DAY_MS;
const IV_BYTES = 12;

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function importKey(keyB64: string): Promise<CryptoKey> {
  const raw = b64ToBytes(keyB64);
  if (raw.length !== 32) throw new Error('TOKEN_ENC_KEY must be 32 bytes, base64-encoded');
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** Returns base64(iv | ciphertext) using AES-GCM-256 with a random 12-byte iv. */
export async function encryptToken(plain: string, keyB64: string): Promise<string> {
  const key = await importKey(keyB64);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain)),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv, 0);
  out.set(ct, iv.length);
  return bytesToB64(out);
}

export async function decryptToken(enc: string, keyB64: string): Promise<string> {
  const key = await importKey(keyB64);
  const data = b64ToBytes(enc);
  if (data.length <= IV_BYTES) throw new Error('Encrypted token is malformed');
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: data.slice(0, IV_BYTES) },
    key,
    data.slice(IV_BYTES),
  );
  return new TextDecoder().decode(pt);
}

interface AccountTokenRow {
  id: number;
  token_enc: string | null;
  token_expires_at: number | null;
  token_checked_at: number | null;
  token_env_hash: string | null;
}

async function loadAccount(db: D1Database): Promise<AccountTokenRow | null> {
  return db
    .prepare('SELECT id, token_enc, token_expires_at, token_checked_at, token_env_hash FROM account ORDER BY id LIMIT 1')
    .first<AccountTokenRow>();
}

async function sha256Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The owner supplied a (new) IG_ACCESS_TOKEN secret: drop the stored token and remember which secret we adopted. */
async function adoptEnvToken(db: D1Database, accountId: number, hash: string): Promise<void> {
  await db
    .prepare('UPDATE account SET token_enc = NULL, token_expires_at = NULL, token_env_hash = ? WHERE id = ?')
    .bind(hash, accountId)
    .run();
}

export async function getAccessToken(env: Env, db: D1Database): Promise<string> {
  const account = await loadAccount(db);
  const envHash = env.IG_ACCESS_TOKEN ? await sha256Hex(env.IG_ACCESS_TOKEN) : null;
  if (account && env.IG_ACCESS_TOKEN && envHash !== null && account.token_env_hash !== envHash) {
    await adoptEnvToken(db, account.id, envHash);
    return env.IG_ACCESS_TOKEN;
  }
  if (account?.token_enc) {
    if (!env.TOKEN_ENC_KEY) {
      throw new IgError('token', 'A stored token exists but TOKEN_ENC_KEY is not configured');
    }
    try {
      return await decryptToken(account.token_enc, env.TOKEN_ENC_KEY);
    } catch {
      if (env.IG_ACCESS_TOKEN && envHash !== null) {
        await adoptEnvToken(db, account.id, envHash);
        return env.IG_ACCESS_TOKEN;
      }
      throw new IgError(
        'token',
        'The stored token cannot be decrypted (TOKEN_ENC_KEY changed?). Run `wrangler secret put IG_ACCESS_TOKEN` with a fresh token.',
      );
    }
  }
  if (env.IG_ACCESS_TOKEN) return env.IG_ACCESS_TOKEN;
  throw new IgError('token', 'No Instagram access token configured');
}

export async function maybeRefreshToken(
  env: Env,
  db: D1Database,
  client: InstagramClient,
  now: number,
): Promise<'refreshed' | 'not_needed' | 'skipped'> {
  if (env.DEMO_MODE === 'true' || !env.TOKEN_ENC_KEY) return 'skipped';
  const account = await loadAccount(db);
  if (!account) return 'skipped';
  // A secret we have not adopted yet: the stored token (if any) is about to be replaced, so a refresh now
  // would be discarded by the adoption on the next getAccessToken call.
  if (env.IG_ACCESS_TOKEN && account.token_env_hash === null) return 'skipped';
  if (account.token_checked_at !== null && now - account.token_checked_at < CHECK_INTERVAL_MS) {
    return 'skipped';
  }

  await db.prepare('UPDATE account SET token_checked_at = ? WHERE id = ?').bind(now, account.id).run();

  if (account.token_expires_at !== null && account.token_expires_at >= now + REFRESH_WINDOW_MS) {
    return 'not_needed';
  }

  const { accessToken, expiresAt } = await client.refreshToken();
  const enc = await encryptToken(accessToken, env.TOKEN_ENC_KEY);
  await db
    .prepare('UPDATE account SET token_enc = ?, token_expires_at = ? WHERE id = ?')
    .bind(enc, expiresAt, account.id)
    .run();
  return 'refreshed';
}
