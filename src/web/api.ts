import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SessionExpiredError, classifyFailure, classifyResponse } from './apiResponse';
import type { AccountOverview, HealthResponse, PostDetail, PostSummary } from '../shared/api-types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    // 'manual': an expired Access session redirects to a login page we can't render; surface it instead.
    res = await fetch(path, { redirect: 'manual', ...init });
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
  return (await res.json()) as T;
}

const REFRESH = 30_000;

export function useHealth() {
  return useQuery({ queryKey: ['health'], queryFn: () => request<HealthResponse>('/api/health'), refetchInterval: REFRESH });
}

export function usePosts() {
  return useQuery({ queryKey: ['posts'], queryFn: () => request<PostSummary[]>('/api/posts'), refetchInterval: REFRESH });
}

export function usePost(id: string | undefined) {
  return useQuery({
    queryKey: ['post', id],
    queryFn: () => request<PostDetail>(`/api/posts/${encodeURIComponent(id!)}`),
    enabled: id !== undefined,
    refetchInterval: REFRESH,
    // A missing post will not appear by asking again.
    retry: (count, err) =>
      !(err instanceof SessionExpiredError) && !(err instanceof ApiError && err.status === 404) && count < 1,
  });
}

export function useAccountOverview() {
  return useQuery({
    queryKey: ['account-overview'],
    queryFn: () => request<AccountOverview>('/api/account/overview'),
    refetchInterval: REFRESH,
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
      await simulatePost();
      await demoTick();
    },
    onSettled: () => qc.invalidateQueries(),
  });
}

/** Re-renders every `ms` so relative times stay current. */
export function useNow(ms = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
