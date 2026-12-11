/**
 * Responses for Home's API calls, started by an inline script in index.html while the JS bundle downloads.
 * `request()` takes each one at most once; whatever is left is dropped shortly after load so a stale response
 * is never used for a later render.
 */
type EarlyMap = Record<string, Promise<Response> | undefined>;
const holder = globalThis as unknown as { __early?: EarlyMap; __earlyAt?: number };

/** Longer than a slow first open needs to consume them, short enough that nothing stale can be reused. */
export const EARLY_TTL_MS = 15_000;
/**
 * Oldest an early response may be when read. Phone-cold usable is ~0.5 s locally, so even a very slow
 * download and parse finishes well inside 10 s; anything older than that is not a first-open response.
 * `__earlyAt` is stamped by index.html when the fetches start.
 */
export const EARLY_MAX_AGE_MS = 10_000;

export function takeEarly(path: string, init?: RequestInit): Promise<Response> | undefined {
  const early = holder.__early;
  if (!early || init !== undefined) return undefined;
  if (Date.now() - (holder.__earlyAt ?? 0) > EARLY_MAX_AGE_MS) {
    dropEarly();
    return undefined;
  }
  const p = early[path];
  if (!p) return undefined;
  delete early[path];
  return p;
}

export function dropEarly(): void {
  holder.__early = undefined;
  holder.__earlyAt = undefined;
}

if (holder.__early) setTimeout(dropEarly, EARLY_TTL_MS);
