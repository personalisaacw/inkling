import { dehydrate, hydrate, type DehydratedState, type Query, type QueryClient } from '@tanstack/react-query';
import type { PostSummary } from '../shared/api-types';
import { SessionExpiredError } from './apiResponse';
import { trackedPosts } from './home/trackedPosts';

export const STORAGE_KEY = 'inkling-qc';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const WRITE_DELAY_MS = 1000;
/** Storage-safe ceiling on saved post details. Home reads one per tracked post; the network prefetch cap (5) is separate. */
const MAX_PERSIST = 12;
const ALLOWED = new Set(['health', 'posts', 'account-overview', 'growth', 'goal']);

interface Saved {
  buildId: string;
  savedAt: number;
  state: DehydratedState;
}

/** The post-detail keys worth saving: exactly the ones Home prefetches and its cards read. */
function trackedIds(qc: QueryClient): Set<string> {
  const posts = qc.getQueryData<PostSummary[]>(['posts']);
  return new Set(Array.isArray(posts) ? trackedPosts(posts).slice(0, MAX_PERSIST).map((p) => p.id) : []);
}

/** A saved copy that cannot be restored (other build, too old) is useless: remove it rather than keep carrying it. */
function discard(storage: Storage | null): false {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  return false;
}

/**
 * Brings back the last-seen numbers before the first render. Everything restored is marked invalidated, so each
 * query refetches as soon as its screen mounts, exactly like a cold start, just with something to show meanwhile.
 * Returns false (and restores nothing) for a different build, anything over 24 h old, or unusable storage.
 */
export function restoreQueryCache(qc: QueryClient, storage: Storage | null, now: number, buildId: string): boolean {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw) as Partial<Saved> | null;
    if (!saved || saved.buildId !== buildId || typeof saved.savedAt !== 'number') return discard(storage);
    if (saved.savedAt < now - MAX_AGE_MS || saved.savedAt > now + MAX_AGE_MS) return discard(storage);
    const queries = saved.state?.queries;
    if (!Array.isArray(queries)) return false;
    // Each query carries its own age: re-saving an old query on a recent write must not make it look new.
    const fresh = queries.filter((q) => q?.state?.data !== undefined && q.state.dataUpdatedAt >= now - MAX_AGE_MS);
    if (fresh.length === 0) return false;
    hydrate(qc, { mutations: [], queries: fresh });
    qc.invalidateQueries({ refetchType: 'none' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Saves the allowlisted, successful queries: 1 s after the last cache change, and straight away when the page is
 * hidden or going away (an installed iPhone app can be killed without any later event).
 */
export function persistQueryCache(
  qc: QueryClient,
  storage: Storage | null,
  buildId: string,
  opts: { debounceMs?: number } = {},
): () => void {
  if (!storage) return () => {};
  const delay = opts.debounceMs ?? WRITE_DELAY_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idle: number | undefined;
  let last: string | null = null;

  const cancelIdle = () => {
    if (idle !== undefined && typeof cancelIdleCallback === 'function') cancelIdleCallback(idle);
    idle = undefined;
  };
  const write = () => {
    clearTimeout(timer);
    timer = undefined;
    cancelIdle();
    try {
      const ids = trackedIds(qc);
      const shouldDehydrateQuery = (q: Query) => {
        // Any allowlisted query holding data counts, even when its latest refetch failed: offline or failing reopens
        // must keep showing the saved numbers on the next reopen too.
        if (q.state.data === undefined) return false;
        const [head, id] = q.queryKey;
        if (head === 'post') return typeof id === 'string' && ids.has(id);
        return typeof head === 'string' && ALLOWED.has(head);
      };
      const dehydrated = dehydrate(qc, { shouldDehydrateQuery });
      // Saved as plain success states; dataUpdatedAt stays the last good fetch, so the 24 h max age still counts from it.
      const state: DehydratedState = {
        ...dehydrated,
        queries: dehydrated.queries.map((q) => ({ ...q, state: { ...q.state, status: 'success', error: null, fetchStatus: 'idle' } })),
      };
      if (state.queries.length === 0) {
        if (last !== '') storage.removeItem(STORAGE_KEY);
        last = '';
        return;
      }
      // Identical content (savedAt aside) is not rewritten: polls that return the same numbers cost nothing.
      // (dehydratedAt changes on every call, so it is left out of the comparison.)
      const body = JSON.stringify(state, (k, v: unknown) => (k === 'dehydratedAt' ? undefined : v));
      if (body === last) return;
      storage.setItem(STORAGE_KEY, JSON.stringify({ buildId, savedAt: Date.now(), state } satisfies Saved));
      last = body;
    } catch {
      /* private mode, quota, or serialisation failure: nothing saved, nothing thrown */
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    cancelIdle();
    // Debounce, then do the serialising when the main thread is idle (the immediate paths below skip this).
    timer = setTimeout(() => {
      timer = undefined;
      if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(write, { timeout: 2000 });
      else write();
    }, delay);
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') write();
  };

  const unsubscribe = qc.getQueryCache().subscribe(schedule);
  const hasDoc = typeof document !== 'undefined';
  const hasWin = typeof window !== 'undefined';
  if (hasDoc) document.addEventListener('visibilitychange', onVisibility);
  if (hasWin) window.addEventListener('pagehide', write);
  return () => {
    unsubscribe();
    clearTimeout(timer);
    cancelIdle();
    if (hasDoc) document.removeEventListener('visibilitychange', onVisibility);
    if (hasWin) window.removeEventListener('pagehide', write);
  };
}

/**
 * A lapsed sign-in means saved numbers must go: drop the saved copy and reset the cache so every screen falls back
 * to the sign-in state. Guarded on there being data to drop: after the reset the refetches fail the same way, and
 * without the guard each of those failures would reset again.
 */
export function clearOnSessionExpiry(qc: QueryClient, storage: Storage | null): () => void {
  return qc.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'error' || !(event.action.error instanceof SessionExpiredError)) return;
    if (!qc.getQueryCache().getAll().some((q) => q.state.data !== undefined)) return;
    try {
      storage?.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    void qc.resetQueries();
  });
}
