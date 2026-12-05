import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { postQuery } from '../api';
import { queryClient } from '../queryClient';
import { rootRoute } from './root';

/** The page (and the charting library) loads on demand so Home and Posts stay light. */
export const postRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/posts/$id',
  // Warm the detail before the page swaps in, so the view transition captures the real header, not a skeleton.
  // prefetchQuery never throws: a 404 or an offline API is shown by the page itself.
  loader: ({ params }) => queryClient.prefetchQuery(postQuery(params.id)),
  component: lazyRouteComponent(() => import('./PostPage')),
});
