import { useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './api';

const KEY = ['flags'] as const;

/**
 * One-time UI flags kept on the account (e.g. 'gap-hint').
 * `flags` is null until they load and when loading fails, so callers hide one-time UI in both cases
 * and it never flashes for someone who already dismissed it.
 */
export function useFlags(): { flags: Set<string> | null; set: (flag: string) => Promise<void> } {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => request<{ flags: string[] }>('/api/me/flags'),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const flags = q.data ? new Set(q.data.flags) : null;
  const set = async (flag: string) => {
    // Optimistic: hide at once. A failed PUT only means the hint may return next session.
    qc.setQueryData<{ flags: string[] }>(KEY, (old) => ({ flags: [...new Set([...(old?.flags ?? []), flag])] }));
    try {
      await request<unknown>(`/api/me/flags/${encodeURIComponent(flag)}`, { method: 'PUT' });
    } catch {
      /* ignore */
    }
  };
  return { flags, set };
}
