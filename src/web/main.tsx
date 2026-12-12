import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createRouter } from '@tanstack/react-router';
import { registerSW } from 'virtual:pwa-register';
import { goalRoute } from './routes/goal';
import { growthRoute } from './routes/growth';
import { indexRoute } from './routes/index';
import { postRoute } from './routes/post';
import { postsRoute } from './routes/posts';
import { rootRoute } from './routes/root';
import { prefersReducedMotion, trackViewTransitions } from './motion';
import { isPhone } from './swipe/usePhone';
import { isTabPath } from './swipe/paths';
import { clearOnSessionExpiry, persistQueryCache, restoreQueryCache } from './persist';
import { queryClient } from './queryClient';
import { SWIPE_FLOOR, SWIPE_TEST } from './swipe/testHooks';
import { startMeterIfEnabled } from './swipe/meter';
import './styles.css';

const routeTree = rootRoute.addChildren([indexRoute, postsRoute, postRoute, goalRoute, growthRoute]);
// The router feature-detects document.startViewTransition. It is switched on only once the first load has
// resolved: a transition on the initial load has nothing to morph from and would block the pointer for 420ms.
const router = createRouter({ routeTree, defaultPreload: 'intent', defaultPreloadDelay: 0 });
if (!prefersReducedMotion()) {
  trackViewTransitions();
  const off = router.subscribe('onResolved', () => {
    off();
    // On phones a change between tabs is the pager's slide (no crossfade, scroll remembered per tab); anything
    // else, and every navigation off a phone, keeps the view transition.
    router.update({
      defaultViewTransition: {
        // Tapping the tab you are on is not a slide: it keeps the crossfade and the scroll to top.
        types: ({ fromLocation, toLocation }) => (isPhone() && isTabPath(fromLocation?.pathname) && isTabPath(toLocation.pathname) && fromLocation?.pathname !== toLocation.pathname ? false : []),
      },
    });
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

registerSW({ immediate: true });

// Show the last-seen numbers on the first frame; every restored query still refetches as its screen mounts.
const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null; // blocked storage: behave as if nothing was ever saved
  }
})();
restoreQueryCache(queryClient, storage, Date.now(), __BUILD_ID__);
persistQueryCache(queryClient, storage, __BUILD_ID__);
clearOnSessionExpiry(queryClient, storage);
if (SWIPE_TEST) (window as unknown as { __queryClient: typeof queryClient }).__queryClient = queryClient;

startMeterIfEnabled();
const floorKind = SWIPE_FLOOR;
if (floorKind) {
  // Test-only calibration page for the perf spec; its code is a separate chunk that no user path loads.
  void import('./swipe/floor').then((m) => m.mountFloor(floorKind));
} else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}
