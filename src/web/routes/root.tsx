import { useState } from 'react';
import { Link, Outlet, createRootRoute, useRouterState } from '@tanstack/react-router';
import { EmptyState } from '../components/EmptyState';
import { Mark } from '../components/brand/Mark';
import { brand } from '../../brand/brand';
import { usePosts } from '../api';
import { GlassBackdrop } from '../surface/GlassBackdrop';
import { SurfaceGallery } from '../surface/SurfaceGallery';
import { SurfaceHint } from '../surface/SurfaceHint';
import { useSurface } from '../surface/surface';
import { useLongPress } from '../surface/useLongPress';
import { HeaderMenu } from '../components/HeaderMenu';
import { PillNav } from '../nav/PillNavBar';
import { SwipeShell } from '../swipe/SwipeShell';
import { isShellPath } from '../swipe/paths';
import { usePhone } from '../swipe/usePhone';

function Shell() {
  // The Shell only needs the list for the glass backdrop, so it does not poll it for the other styles.
  const [surface] = useSurface();
  const posts = usePosts({ enabled: surface === 'glass' });
  const [gallery, setGallery] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Phones show the pager (three mounted tab pages) on the tab and post routes; everything else is the plain outlet.
  const swipe = usePhone() && isShellPath(pathname);
  const pageRef = useLongPress<HTMLDivElement>(() => setGallery(true));
  return (
    <>
    <GlassBackdrop url={posts.data?.[0]?.thumbnailUrl ?? null} />
    <PillNav inert={gallery} />
    <div
      ref={pageRef}
      className="page-root mx-auto w-full max-w-6xl px-4 sm:px-8 pb-16"
      data-gallery={gallery ? 'open' : undefined}
      inert={gallery}
    >
      <header className="controls-header flex items-center sm:min-h-16 sm:sticky sm:top-0 sm:z-[38] sm:border-b-0 justify-between gap-4 border-b border-line pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link
          to="/"
          className="inline-flex items-center gap-2 min-h-11 text-ink no-underline font-[650] tracking-[-0.025em]"
        >
          <Mark size={24} />
          {brand.name}
        </Link>
        <div className="flex items-center gap-2 sm:gap-5">
        <HeaderMenu onOpenStyle={() => setGallery(true)} />
        </div>
      </header>
      <main className="pt-6 sm:pt-10">
        {swipe ? <SwipeShell /> : <Outlet />}
      </main>
    </div>
    <SurfaceGallery open={gallery} onClose={() => setGallery(false)} />
    <SurfaceHint suppressed={gallery} />
    </>
  );
}

function NotFound() {
  return (
    <EmptyState
      title="Page not found"
      action={
        <Link to="/" className="inline-flex items-center min-h-11 font-medium text-signal-text underline underline-offset-2">
          Back to Home
        </Link>
      }
    >
      There is nothing at this address.
    </EmptyState>
  );
}

export const rootRoute = createRootRoute({ component: Shell, notFoundComponent: NotFound });
