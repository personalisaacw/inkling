/**
 * Responses for Home's API calls, started by an inline script in index.html while the JS bundle downloads.
 * `request()` takes each one at most once; whatever is left is dropped shortly after load so a stale response
 * is never used for a later render.
 */
type EarlyMap = Record<string, Promise<Response> | undefined>;
const holder = globalThis as unknown as { __early?: EarlyMap };

/** Longer than a slow first open needs to consume them, short enough that nothing stale can be reused. */
export const EARLY_TTL_MS = 15_000;

export function takeEarly(path: string, init?: RequestInit): Promise<Response> | undefined {
  const early = holder.__early;
  if (!early || init !== undefined) return undefined;
  const p = early[path];
  if (!p) return undefined;
  delete early[path];
  return p;
}

export function dropEarly(): void {
  holder.__early = undefined;
}

if (holder.__early) setTimeout(dropEarly, EARLY_TTL_MS);
