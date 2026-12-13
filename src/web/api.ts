import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SessionExpiredError, classifyFailure, classifyResponse, retryOnce } from './apiResponse';
import type { AccountOverview, GoalMonthResponse, GoalResponse, GoalSaveBody, GrowthResponse, HealthResponse, PostDetail, PostSummary, RefreshResponse } from '../shared/api-types';
import type { GrowthRange } from '../shared/growth';
import { dropEarly, takeEarly } from './early';
import { BACKSTOP_MS, detailRefetchInterval } from './refresh';
import { useLiveGate, usePollGate, useTickGate } from './swipe/activity';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    // 'manual': an expired Access session redirects to a login page we can't render; surface it instead.
    res = await (takeEarly(path, init) ?? fetch(path, { redirect: 'manual', ...init }));
  } catch (err) {
    if (classifyFailure(err) === 'unreachable') throw new ApiError('Could not reach the server.', null);
    throw err;
  }
  const kind = classifyResponse(res);
  if (kind === 'session_expired') throw new SessionExpiredError();
  if (kind === 'http_error') {
    let detail = '';
    try {
      detail = ((await res.json()) as { error?: string }).error ?? '';
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(detail || (res.status >= 500 ? `The server is not responding (${res.status}).` : `Request failed (${res.status}).`), res.status);
  }
  if (res.status === 204) return undefined as T; // success with no body
  return (await res.json()) as T;
}

/** List-level queries: refetch on open/focus, on Refresh, and on a slow backstop. */
const LIST = { staleTime: 60_000, refetchOnWindowFocus: true } as const;

export function useHealth() {
  const notifyOnChangeProps = useLiveGate(['health']);
  const refetchInterval = usePollGate(['health'], BACKSTOP_MS);
  return useQuery({ queryKey: ['health'], queryFn: () => request<HealthResponse>('/api/health'), ...LIST, refetchInterval, notifyOnChangeProps });
}

export const postsQuery = () => ({ queryKey: ['posts'] as const, queryFn: () => request<PostSummary[]>('/api/posts') });

export function usePosts({ enabled = true }: { enabled?: boolean } = {}) {
  const notifyOnChangeProps = useLiveGate(['posts']);
  const refetchInterval = usePollGate(['posts'], BACKSTOP_MS);
  return useQuery({ ...postsQuery(), ...LIST, refetchInterval, enabled, notifyOnChangeProps });
}

/** The post-detail query, shared by the hook and the route loader that warms it before navigation. */
export function postQuery(id: string) {
  return {
    queryKey: ['post', id] as const,
    queryFn: () => request<PostDetail>(`/api/posts/${encodeURIComponent(id)}`),
    // A missing post will not appear by asking again, and a lapsed session needs a sign-in, not a retry.
    retry: (count: number, err: Error) => retryOnce(count, err) && !(err instanceof ApiError && err.status === 404),
  };
}

export function usePost(id: string | undefined) {
  return useQuery({
    ...postQuery(id ?? ''),
    enabled: id !== undefined,
    refetchInterval: (q) => detailRefetchInterval(q.state.data?.post.postedAt ?? null, Date.now()),
  });
}

export function useAccountOverview() {
  const notifyOnChangeProps = useLiveGate(['account-overview']);
  const refetchInterval = usePollGate(['account-overview'], BACKSTOP_MS);
  return useQuery({
    queryKey: ['account-overview'],
    queryFn: () => request<AccountOverview>('/api/account/overview'),
    ...LIST,
    refetchInterval,
    notifyOnChangeProps,
  });
}

export function simulatePost() {
  return request<{ id: string }>('/api/demo/simulate-post', { method: 'POST' });
}

export function demoTick() {
  return request<unknown>('/api/demo/tick', { method: 'POST' });
}

/** Demo only: add a fake post, run a collector tick, then refresh everything. */
export function useSimulatePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      dropEarly();
      await simulatePost();
      await demoTick();
    },
    onSettled: () => qc.invalidateQueries(),
  });
}

export function refreshNow() {
  dropEarly(); // a refresh must never be answered by a response fetched before the tap
  return request<RefreshResponse>('/api/refresh', { method: 'POST' });
}

/** Ask the Worker to check Instagram now, then reload everything. */
export function useRefresh() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: refreshNow,
    onSettled: () => qc.invalidateQueries(),
  });
}

export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Paths Home asks for on open. index.html starts the same requests early, so these strings must match it exactly. */
export const goalPath = (tz: string) => `/api/goal?tz=${encodeURIComponent(tz)}`;
export const growthPath = (range: GrowthRange, tz: string) => `/api/growth?range=${range}&tz=${encodeURIComponent(tz)}`;

export function useGoal() {
  const notifyOnChangeProps = useLiveGate(['goal']);
  const refetchInterval = usePollGate(['goal'], BACKSTOP_MS);
  return useQuery({
    queryKey: ['goal'],
    queryFn: () => request<GoalResponse>(goalPath(deviceTimeZone())),
    ...LIST,
    refetchInterval,
    notifyOnChangeProps,
  });
}

export function growthQuery(range: GrowthRange) {
  return {
    queryKey: ['growth', range] as const,
    queryFn: () => request<GrowthResponse>(growthPath(range, deviceTimeZone())),
  };
}

export function useGrowth(range: GrowthRange) {
  const notifyOnChangeProps = useLiveGate(['growth', range]);
  const refetchInterval = usePollGate(['growth', range], BACKSTOP_MS);
  return useQuery({
    ...growthQuery(range),
    ...LIST,
    refetchInterval,
    placeholderData: keepPreviousData,
    notifyOnChangeProps,
  });
}

export function useGoalMonth(month: string | undefined) {
  return useQuery({
    queryKey: ['goal-month', month ?? 'current'],
    queryFn: () => {
      const q = new URLSearchParams({ tz: deviceTimeZone() });
      if (month) q.set('m', month);
      return request<GoalMonthResponse>(`/api/goal/month?${q}`);
    },
    ...LIST,
    refetchInterval: BACKSTOP_MS,
  });
}

export function useSaveGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: GoalSaveBody) =>
      request<unknown>('/api/goal', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['goal'] }), qc.invalidateQueries({ queryKey: ['goal-month'] })]),
  });
}

/** Saves (or, with null, clears) a Reel's length in seconds, then refetches the post so the row and sheet update at once. */
export function useSaveReelLength(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (seconds: number | null) =>
      request<void>(`/api/posts/${encodeURIComponent(id)}/length`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ seconds }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['post', id] }),
  });
}

/**
 * Re-renders every `ms` so relative times stay current. On a page of the phone shell that is not on screen the tick
 * goes through the background queue (see useTickGate), so it never renders during a gesture.
 */
export function useNow(ms = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  const tick = useTickGate();
  useEffect(() => {
    const id = setInterval(() => tick(() => setNow(Date.now())), ms);
    return () => clearInterval(id);
  }, [ms, tick]);
  return now;
}
