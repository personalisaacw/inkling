import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, goalPath, growthPath, refreshNow, request } from '../../src/web/api';
import { SessionExpiredError } from '../../src/web/apiResponse';
import { EARLY_MAX_AGE_MS, dropEarly, takeEarly } from '../../src/web/early';

const g = globalThis as unknown as { __early?: Record<string, Promise<Response>>; __earlyAt?: number };
const seed = (m: Record<string, Promise<Response>>) => {
  g.__early = m;
  g.__earlyAt = Date.now();
};
const res = (init: { status?: number; type?: string; body?: unknown }) =>
  ({ ok: (init.status ?? 200) < 400, status: init.status ?? 200, type: init.type ?? 'basic', json: async () => init.body ?? {} }) as unknown as Response;

afterEach(() => {
  delete g.__early;
  delete g.__earlyAt;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('takeEarly', () => {
  beforeEach(() => {
    seed({ '/api/posts': Promise.resolve(res({})) });
  });
  it('returns once then undefined', () => {
    expect(takeEarly('/api/posts')).toBeDefined();
    expect(takeEarly('/api/posts')).toBeUndefined();
  });
  it('ignores non-GET and any init, and leaves the entry for a plain call', () => {
    expect(takeEarly('/api/posts', { method: 'POST' })).toBeUndefined();
    expect(takeEarly('/api/posts', {})).toBeUndefined();
    expect(takeEarly('/api/posts')).toBeDefined();
  });
  it('is undefined when nothing was started', () => {
    delete g.__early;
    expect(takeEarly('/api/posts')).toBeUndefined();
  });
});

describe('stale early responses', () => {
  it('refuses and drops an entry older than the max age', () => {
    vi.useFakeTimers();
    seed({ '/api/posts': Promise.resolve(res({})) });
    vi.advanceTimersByTime(EARLY_MAX_AGE_MS + 1);
    expect(takeEarly('/api/posts')).toBeUndefined();
    expect(g.__early).toBeUndefined();
  });
  it('still serves an entry inside the max age', () => {
    vi.useFakeTimers();
    seed({ '/api/posts': Promise.resolve(res({})) });
    vi.advanceTimersByTime(EARLY_MAX_AGE_MS - 1);
    expect(takeEarly('/api/posts')).toBeDefined();
  });
  it('dropEarly clears everything', () => {
    seed({ '/api/posts': Promise.resolve(res({})) });
    dropEarly();
    expect(takeEarly('/api/posts')).toBeUndefined();
  });
  it('a refresh never receives an early response', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(res({ body: { refreshed: true } }));
    vi.stubGlobal('fetch', fetchSpy);
    seed({ '/api/posts': Promise.resolve(res({ body: { old: true } })), '/api/health': Promise.resolve(res({})) });
    await refreshNow();
    expect(takeEarly('/api/posts')).toBeUndefined();
    expect(takeEarly('/api/health')).toBeUndefined();
  });
});

describe('early response is classified like a normal one', () => {
  const fetchSpy = vi.fn();
  beforeEach(() => {
    fetchSpy.mockReset();
    vi.stubGlobal('fetch', fetchSpy);
  });
  it('opaqueredirect is a session expiry', async () => {
    seed({ '/api/posts': Promise.resolve(res({ type: 'opaqueredirect', status: 0 })) });
    await expect(request('/api/posts')).rejects.toBeInstanceOf(SessionExpiredError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it('500 is an ApiError with the status', async () => {
    seed({ '/api/posts': Promise.resolve(res({ status: 500 })) });
    const err = (await request('/api/posts').catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(500);
  });
  it('a rejected early fetch is "Could not reach the server."', async () => {
    seed({ '/api/posts': Promise.reject(new TypeError('x')) });
    await expect(request('/api/posts')).rejects.toMatchObject({ message: 'Could not reach the server.', status: null });
  });
  it('a consumed entry falls back to fetch next time; a POST never takes it', async () => {
    fetchSpy.mockResolvedValue(res({ body: { ok: 1 } }));
    seed({ '/api/posts': Promise.resolve(res({ body: { early: 1 } })) });
    await request('/api/posts', { method: 'POST' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await request('/api/posts')).toEqual({ early: 1 });
    expect(await request('/api/posts')).toEqual({ ok: 1 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

describe('index.html early script', () => {
  const html = readFileSync('index.html', 'utf8');
  const src = /<script data-early>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
  const run = (pathname: string, tz: string) => {
    const calls: [string, RequestInit][] = [];
    const win: Record<string, unknown> = {};
    const fakeFetch = (p: string, i: RequestInit) => (calls.push([p, i]), Promise.reject(new Error('x')));
    const fakeIntl = { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: tz }) }) };
    new Function('window', 'location', 'fetch', 'Intl', src)(win, { pathname }, fakeFetch, fakeIntl);
    return { calls, win };
  };
  it('requests exactly the paths api.ts builds, with manual redirect', () => {
    const tz = 'America/Port-au-Prince+x';
    const { calls, win } = run('/', tz);
    expect(calls.map((c) => c[0]).sort()).toEqual(
      ['/api/health', '/api/posts', '/api/account/overview', growthPath('week', tz), goalPath(tz)].sort(),
    );
    for (const [, init] of calls) expect(init).toEqual({ redirect: 'manual', credentials: 'same-origin' });
    expect(Object.keys(win.__early as object).sort()).toEqual(calls.map((c) => c[0]).sort());
  });
  it('does nothing off the home route', () => {
    const { calls, win } = run('/growth', 'UTC');
    expect(calls).toEqual([]);
    expect(win.__early).toBeUndefined();
  });
});
