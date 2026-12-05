import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { postQuery } from '../api';
import { prefersReducedMotion } from '../motion';
import { queryClient } from '../queryClient';
import { rootRoute } from './root';

/** Longest the first visit to a post holds navigation: about two view-transition steps. Beyond it the page swaps in and shows its own skeleton. */
export const WARM_CAP_MS = 800;

/**
 * Warm the detail before the page swaps in, so the view transition captures the real header and not a skeleton.
 * Cached data (even stale) is not waited on: the page's own query refreshes it in the background.
 * Never throws: a 404 or an offline API is shown by the page itself.
 */
function warmPost(id: string): Promise<void> | void {
  const q = postQuery(id);
  if (queryClient.getQueryData(q.queryKey) !== undefined) return;
  // No view transition to wait for (unsupported, or reduced motion skips it): just swap the page in.
  if (typeof document === 'undefined' || !document.startViewTransition || prefersReducedMotion()) return;
  const cap = new Promise<void>((resolve) => setTimeout(resolve, WARM_CAP_MS));
  return Promise.race([queryClient.prefetchQuery(q), cap]);
}

/** The page (and the charting library) loads on demand so Home and Posts stay light. */
export const postRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/posts/$id',
  loader: ({ params }) => warmPost(params.id),
  component: lazyRouteComponent(() => import('./PostPage')),
});
