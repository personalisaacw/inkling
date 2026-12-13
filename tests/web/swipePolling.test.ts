import { QueryObserver, environmentManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryClient } from '../../src/web/queryClient';
import { nudgePolling, pollsOn, setActivity } from '../../src/web/swipe/activity';

afterEach(() => setActivity({ activeTab: null, gesture: false }));

describe('pollsOn (spec 6.7: polling pauses on non-adjacent screens)', () => {
  it('a page polls when it is active or next to the active one', () => {
    for (const a of [0, 1, 2] as const) {
      for (const t of [0, 1, 2] as const) expect(pollsOn({ activeTab: a, gesture: false }, t)).toBe(Math.abs(a - t) <= 1);
    }
  });
  it('Home and Growth do not poll while Home or Growth is on screen at the far end', () => {
    expect(pollsOn({ activeTab: 0, gesture: false }, 2)).toBe(false);
    expect(pollsOn({ activeTab: 2, gesture: false }, 0)).toBe(false);
  });
  it('on a post (no active tab) only Posts, underneath it, polls', () => {
    expect([0, 1, 2].map((t) => pollsOn({ activeTab: null, gesture: false }, t as 0 | 1 | 2))).toEqual([false, true, false]);
  });
});

describe('the interval follows the activity once nudged', () => {
  // React Query starts no refetch timers when it takes the process for a server (no window).
  beforeEach(() => {
    environmentManager.setIsServer(() => false);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    environmentManager.setIsServer(() => typeof window === 'undefined');
    queryClient.clear();
  });

  it('no refetch while non-adjacent; polling resumes when the page becomes adjacent', async () => {
    let calls = 0;
    let active: 0 | 1 | 2 = 2;
    const key = ['poll-gate-test'];
    const obs = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => ++calls,
      staleTime: 0,
      refetchInterval: () => (pollsOn({ activeTab: active, gesture: false }, 0) ? 1000 : false),
    });
    const off = obs.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(10);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toBe(1);
    active = 1;
    nudgePolling(key);
    await vi.advanceTimersByTimeAsync(2500);
    expect(calls).toBeGreaterThanOrEqual(3);
    const n = calls;
    active = 2;
    nudgePolling(key);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toBe(n);
    off();
  });
});
