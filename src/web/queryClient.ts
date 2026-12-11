import { QueryClient } from '@tanstack/react-query';
import { retryOnce } from './apiResponse';

/** One client for the app and for route loaders (which warm the cache before a view transition). */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: retryOnce, staleTime: 10_000 } },
});
