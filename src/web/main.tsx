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
import { preloadScreens } from './preload';
import { queryClient } from './queryClient';
import './styles.css';

const routeTree = rootRoute.addChildren([indexRoute, postsRoute, postRoute, goalRoute, growthRoute]);
// The router feature-detects document.startViewTransition. It is switched on only once the first load has
// resolved: a transition on the initial load has nothing to morph from and would block the pointer for 420ms.
const router = createRouter({ routeTree });
const offPreload = router.subscribe('onResolved', () => {
  offPreload();
  preloadScreens();
});
if (!prefersReducedMotion()) {
  trackViewTransitions();
  const off = router.subscribe('onResolved', () => {
    off();
    router.update({ defaultViewTransition: true });
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
