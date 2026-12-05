import { QueryClient } from '@tanstack/react-query';

/** One client for the app and for route loaders (which warm the cache before a view transition). */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 10_000 } },
});
