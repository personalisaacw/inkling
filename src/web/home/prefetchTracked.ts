import type { QueryClient } from '@tanstack/react-query';
import type { PostSummary } from '../../shared/api-types';
import { postQuery } from '../api';

const MAX_PREFETCH = 5;

/** Warm the detail of the newest tracked posts (the ones most likely tapped next). Never throws; skips cached ones. */
export function prefetchTracked(qc: QueryClient, tracked: PostSummary[]): void {
  [...tracked]
    .sort((a, b) => b.postedAt - a.postedAt)
    .slice(0, MAX_PREFETCH)
    .forEach((p) => {
      const q = postQuery(p.id);
      if (qc.getQueryData(q.queryKey) !== undefined) return;
      void qc.prefetchQuery(q).catch(() => {});
    });
}
