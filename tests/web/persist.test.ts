import { QueryClient, dehydrate } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { SessionExpiredError } from '../../src/web/apiResponse';
import { clearOnSessionExpiry, persistQueryCache, restoreQueryCache } from '../../src/web/persist';
import type { PostSummary } from '../../src/shared/api-types';

const KEY = 'inkling-qc';
const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;

function fakeStorage(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

const BASE = Date.now() - 60_000; // recent, so Home's two-day card limit keeps these posts
const post = (i: number, status = 'tracking') => ({ id: `p${i}`, postedAt: BASE + i, status }) as unknown as PostSummary;
const flush = () => new Promise((r) => setTimeout(r, 0));

function seeded(posts: PostSummary[] = [post(1)]) {
  const qc = new QueryClient();
  qc.setQueryData(['health'], { ok: true });
  qc.setQueryData(['posts'], posts);
  qc.setQueryData(['account-overview'], { a: 1 });
  qc.setQueryData(['growth', '30d'], { g: 1 });
  qc.setQueryData(['goal'], { goal: 1 });
  return qc;
}

describe('persist', () => {
  it('round trip restores allowlisted success queries and marks them stale', async () => {
    const storage = fakeStorage();
    const qc = seeded();
    const stop = persistQueryCache(qc, storage, 'b1', { debounceMs: 0 });
    qc.setQueryData(['goal'], { goal: 2 });
    await flush();
    stop();
    expect(storage.getItem(KEY)).not.toBeNull();

    const fresh = new QueryClient();
    expect(restoreQueryCache(fresh, storage, Date.now(), 'b1')).toBe(true);
    expect(fresh.getQueryData(['posts'])).toEqual([post(1)]);
    expect(fresh.getQueryData(['growth', '30d'])).toEqual({ g: 1 });
    expect(fresh.getQueryState(['posts'])?.isInvalidated).toBe(true);
    expect(fresh.getQueryState(['goal'])?.isInvalidated).toBe(true);
  });

  it('build id mismatch restores nothing', async () => {
    const storage = fakeStorage();
    const stop = persistQueryCache(seeded(), storage, 'old', { debounceMs: 0 });
    await flush();
    stop();
    const fresh = new QueryClient();
    expect(restoreQueryCache(fresh, storage, Date.now(), 'new')).toBe(false);
    expect(fresh.getQueryCache().getAll()).toHaveLength(0);
  });

  it('a rejected saved copy (other build, or too old) is removed from storage', async () => {
    const storage = fakeStorage();
    const qc1 = seeded();
    const stop = persistQueryCache(qc1, storage, 'old', { debounceMs: 0 });
    qc1.setQueryData(['goal'], { goal: 2 });
    await flush();
    stop();
    expect(storage.getItem(KEY)).not.toBeNull();
    expect(restoreQueryCache(new QueryClient(), storage, Date.now(), 'new')).toBe(false);
    expect(storage.getItem(KEY)).toBeNull();

    const qc2 = seeded();
    const stop2 = persistQueryCache(qc2, storage, 'b1', { debounceMs: 0 });
    qc2.setQueryData(['goal'], { goal: 2 });
    await flush();
    stop2();
    expect(restoreQueryCache(new QueryClient(), storage, Date.now() + 25 * HOUR, 'b1')).toBe(false);
    expect(storage.getItem(KEY)).toBeNull();
  });

  it('older than 24h restores nothing', async () => {
    const storage = fakeStorage();
    const stop = persistQueryCache(seeded(), storage, 'b1', { debounceMs: 0 });
    await flush();
    stop();
    const fresh = new QueryClient();
    expect(restoreQueryCache(fresh, storage, Date.now() + 25 * HOUR, 'b1')).toBe(false);
    expect(fresh.getQueryCache().getAll()).toHaveLength(0);
  });

  it('a query last updated more than 24h ago is dropped even when the save is recent', () => {
    const qc = new QueryClient();
    qc.setQueryData(['posts'], [post(1)], { updatedAt: NOW - 30 * HOUR });
    qc.setQueryData(['goal'], { g: 1 }, { updatedAt: NOW - HOUR });
    const storage = fakeStorage({
      [KEY]: JSON.stringify({ buildId: 'b1', savedAt: NOW, state: dehydrateAll(qc) }),
    });
    const fresh = new QueryClient();
    expect(restoreQueryCache(fresh, storage, NOW, 'b1')).toBe(true);
    expect(fresh.getQueryData(['posts'])).toBeUndefined();
    expect(fresh.getQueryData(['goal'])).toEqual({ g: 1 });
  });

  it('non-tracked post details are not saved', async () => {
    const storage = fakeStorage();
    const qc = seeded([post(1, 'complete'), post(2, 'tracking')]);
    qc.setQueryData(['post', 'p2'], { d: 2 });
    qc.setQueryData(['post', 'p1'], { d: 1 });
    qc.setQueryData(['goal-month', 'current'], { m: 1 });
    const stop = persistQueryCache(qc, storage, 'b1', { debounceMs: 0 });
    qc.setQueryData(['goal'], { goal: 2 });
    await flush();
    stop();
    const fresh = new QueryClient();
    restoreQueryCache(fresh, storage, Date.now(), 'b1');
    expect(fresh.getQueryData(['post', 'p2'])).toEqual({ d: 2 });
    expect(fresh.getQueryData(['post', 'p1'])).toBeUndefined();
    expect(fresh.getQueryData(['goal-month', 'current'])).toBeUndefined();
  });

  it('saves every tracked post detail up to 12, newest first', async () => {
    const storage = fakeStorage();
    const posts = Array.from({ length: 14 }, (_, i) => post(i));
    const qc = seeded(posts);
    posts.forEach((p) => qc.setQueryData(['post', p.id], { d: p.id }));
    const stop = persistQueryCache(qc, storage, 'b1', { debounceMs: 0 });
    qc.setQueryData(['goal'], { goal: 2 });
    await flush();
    stop();
    const fresh = new QueryClient();
    restoreQueryCache(fresh, storage, Date.now(), 'b1');
    const kept = posts.filter((p) => fresh.getQueryData(['post', p.id]) !== undefined).map((p) => p.id);
    expect(kept).toHaveLength(12);
    expect(kept).not.toContain('p0');
    expect(kept).not.toContain('p1');
  });

  it('does not rewrite identical content', async () => {
    const storage = fakeStorage();
    let sets = 0;
    const counting = { ...storage, getItem: storage.getItem, removeItem: storage.removeItem, setItem: (k: string, v: string) => { sets++; storage.setItem(k, v); } } as Storage;
    const qc = seeded();
    const stop = persistQueryCache(qc, counting, 'b1', { debounceMs: 0 });
    qc.getQueryCache().notify({ type: 'observerAdded' } as never);
    await flush();
    qc.getQueryCache().notify({ type: 'observerAdded' } as never);
    await flush();
    stop();
    expect(sets).toBe(1);
  });

  it('error queries are not saved', async () => {
    const storage = fakeStorage();
    const qc = seeded();
    await qc.fetchQuery({ queryKey: ['growth', '90d'], queryFn: () => Promise.reject(new Error('x')), retry: false }).catch(() => {});
    const stop = persistQueryCache(qc, storage, 'b1', { debounceMs: 0 });
    qc.setQueryData(['goal'], { goal: 2 });
    await flush();
    stop();
    const fresh = new QueryClient();
    restoreQueryCache(fresh, storage, Date.now(), 'b1');
    expect(fresh.getQueryState(['growth', '90d'])).toBeUndefined();
    expect(fresh.getQueryData(['growth', '30d'])).toEqual({ g: 1 });
  });

  it('a failed refetch keeps the saved copy, with the original data age', async () => {
    const storage = fakeStorage();
    const qc = new QueryClient();
    const lastGood = Date.now() - 2 * HOUR;
    qc.setQueryData(['goal'], { goal: 1 }, { updatedAt: lastGood });
    qc.setQueryData(['posts'], [post(1)], { updatedAt: lastGood });
    const first = persistQueryCache(qc, storage, 'b1', { debounceMs: 0 });
    qc.setQueryData(['health'], { ok: true });
    await flush();
    first();

    // Reopen offline: restore, then every refetch fails (data stays, status becomes 'error').
    const reopened = new QueryClient();
    expect(restoreQueryCache(reopened, storage, Date.now(), 'b1')).toBe(true);
    const stop = persistQueryCache(reopened, storage, 'b1', { debounceMs: 0 });
    await reopened.fetchQuery({ queryKey: ['goal'], queryFn: () => Promise.reject(new Error('offline')), retry: false, staleTime: 0 }).catch(() => {});
    await reopened.fetchQuery({ queryKey: ['posts'], queryFn: () => Promise.reject(new Error('offline')), retry: false, staleTime: 0 }).catch(() => {});
    await flush();
    stop();
    expect(reopened.getQueryState(['goal'])?.status).toBe('error');
    expect(storage.getItem(KEY)).not.toBeNull();

    // The second reopen still has the numbers, and their age still counts from the last good data.
    const second = new QueryClient();
    expect(restoreQueryCache(second, storage, Date.now(), 'b1')).toBe(true);
    expect(second.getQueryData(['goal'])).toEqual({ goal: 1 });
    expect(second.getQueryData(['posts'])).toEqual([post(1)]);
    expect(second.getQueryState(['goal'])?.dataUpdatedAt).toBe(lastGood);
    expect(second.getQueryState(['goal'])?.status).toBe('success');
    expect(second.getQueryState(['goal'])?.error).toBeNull();
  });

  it('one query failing does not drop it while the rest are saved', async () => {
    const storage = fakeStorage();
    const qc = seeded();
    const stop = persistQueryCache(qc, storage, 'b1', { debounceMs: 0 });
    await qc.fetchQuery({ queryKey: ['growth', '30d'], queryFn: () => Promise.reject(new Error('500')), retry: false, staleTime: 0 }).catch(() => {});
    await flush();
    stop();
    const fresh = new QueryClient();
    restoreQueryCache(fresh, storage, Date.now(), 'b1');
    expect(fresh.getQueryData(['growth', '30d'])).toEqual({ g: 1 });
  });

  it('session expiry leaves storage empty even when the saved copy came from failed queries', async () => {
    const storage = fakeStorage();
    const qc = seeded();
    const stopSave = persistQueryCache(qc, storage, 'b1', { debounceMs: 0 });
    qc.setQueryData(['goal'], { goal: 2 });
    await flush();
    const stopClear = clearOnSessionExpiry(qc, storage);
    await qc.fetchQuery({ queryKey: ['goal'], queryFn: () => Promise.reject(new SessionExpiredError()), retry: false, staleTime: 0 }).catch(() => {});
    await flush();
    await flush();
    stopClear();
    stopSave();
    expect(storage.getItem(KEY)).toBeNull();
  });

  it('storage that throws or holds garbage is ignored', async () => {
    const qc = new QueryClient();
    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;
    expect(restoreQueryCache(qc, throwing, NOW, 'b1')).toBe(false);
    expect(restoreQueryCache(qc, fakeStorage({ [KEY]: '{' }), NOW, 'b1')).toBe(false);
    expect(restoreQueryCache(qc, fakeStorage({ [KEY]: '{"buildId":"b1","savedAt":1,"state":5}' }), 1, 'b1')).toBe(false);
    expect(restoreQueryCache(qc, null, NOW, 'b1')).toBe(false);
    const full = seeded();
    const stop = persistQueryCache(full, throwing, 'b1', { debounceMs: 0 });
    expect(() => full.setQueryData(['goal'], { goal: 3 })).not.toThrow();
    await flush();
    stop();
    persistQueryCache(full, null, 'b1', { debounceMs: 0 })();
    clearOnSessionExpiry(full, throwing)();
  });

  it('session expiry clears storage and resets queries', async () => {
    const storage = fakeStorage({ [KEY]: 'saved' });
    const qc = seeded();
    const stop = clearOnSessionExpiry(qc, storage);
    await qc.fetchQuery({ queryKey: ['goal'], queryFn: () => Promise.reject(new SessionExpiredError()), retry: false, staleTime: 0 }).catch(() => {});
    await flush();
    stop();
    expect(storage.getItem(KEY)).toBeNull();
    expect(qc.getQueryData(['posts'])).toBeUndefined();
    expect(qc.getQueryData(['goal'])).toBeUndefined();
  });

  it('session expiry does not loop when the reset queries fail again', async () => {
    const storage = fakeStorage();
    const qc = new QueryClient();
    let calls = 0;
    const fail = () => {
      calls++;
      return Promise.reject(new SessionExpiredError());
    };
    qc.setQueryData(['posts'], [post(1)]);
    const stop = clearOnSessionExpiry(qc, storage);
    const obs = qc.getQueryCache().build(qc, { queryKey: ['goal'], queryFn: fail, retry: false });
    await obs.fetch().catch(() => {});
    await flush();
    await qc.fetchQuery({ queryKey: ['goal'], queryFn: fail, retry: false, staleTime: 0 }).catch(() => {});
    await flush();
    stop();
    expect(calls).toBeLessThan(5);
  });
});

function dehydrateAll(qc: QueryClient) {
  return dehydrate(qc);
}
