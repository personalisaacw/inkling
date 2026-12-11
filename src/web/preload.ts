/**
 * Once Home's numbers are on screen, fetch the lazy screens in idle time so opening them later is instant.
 * Safe to call more than once: the work runs a single time.
 */
import { prefetchGrowth, storedGrowthRange } from './growth/prefetchGrowth';
import { queryClient } from './queryClient';

let started = false;

export function preloadScreens(): void {
  if (started) return;
  started = true;
  const load = () => {
    void import('./growth/GrowthPage').catch(() => {});
    void import('./routes/PostPage').catch(() => {});
    // And the data Growth opens with, so the tap shows the chart without waiting for the network.
    prefetchGrowth(queryClient, storedGrowthRange());
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(load);
  else setTimeout(load, 1500);
}
