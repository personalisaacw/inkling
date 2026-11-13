/** Pure classification of API responses, so session expiry is told apart from an unreachable server. */
export type ResponseKind = 'ok' | 'session_expired' | 'http_error';

export class SessionExpiredError extends Error {
  constructor() {
    super('Your sign-in expired.');
    this.name = 'SessionExpiredError';
  }
}

/**
 * Requests use `redirect: 'manual'`: when Cloudflare Access has expired the session it answers with a
 * redirect to its login page, which fetch reports as an opaque redirect (or Access/the Worker sends 401).
 */
export function classifyResponse(res: { type: string; status: number; ok: boolean }): ResponseKind {
  if (res.type === 'opaqueredirect' || res.status === 401) return 'session_expired';
  return res.ok ? 'ok' : 'http_error';
}

/** A fetch that throws never reached the server (offline, DNS, blocked request). */
export function classifyFailure(_err: unknown): 'unreachable' {
  return 'unreachable';
}
