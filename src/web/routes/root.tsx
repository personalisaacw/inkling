import { useState } from 'react';
import { Link, Outlet, createRootRoute } from '@tanstack/react-router';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { Mark } from '../components/brand/Mark';
import { brand } from '../../brand/brand';
import { usePosts } from '../api';
import { GlassBackdrop } from '../surface/GlassBackdrop';
import { SurfaceGallery } from '../surface/SurfaceGallery';
import { SurfaceHint } from '../surface/SurfaceHint';
import { useSurface } from '../surface/surface';
import { useLongPress } from '../surface/useLongPress';
import { HeaderMenu } from '../components/HeaderMenu';

// Tab bar below 640px (fixed, bottom); inline items in the header from 640px up.
const navClass =
  'flex flex-1 flex-col items-center justify-center gap-1 min-h-[var(--tabbar-h)] text-xs font-medium text-ink-2 no-underline border-t-2 border-transparent hover:text-ink data-[status=active]:text-ink data-[status=active]:border-signal ' +
  'sm:flex-none sm:flex-row sm:inline-flex sm:gap-0 sm:min-h-11 sm:px-1 sm:text-sm sm:border-t-0 sm:border-b-2';

function Shell() {
  // The Shell only needs the list for the glass backdrop, so it does not poll it for the other styles.
  const [surface] = useSurface();
  const posts = usePosts({ enabled: surface === 'glass' });
  const [gallery, setGallery] = useState(false);
  const pageRef = useLongPress<HTMLDivElement>(() => setGallery(true));
  return (
    <>
    <GlassBackdrop url={posts.data?.[0]?.thumbnailUrl ?? null} />
    <div
      ref={pageRef}
      className="page-root mx-auto w-full max-w-6xl px-4 sm:px-8 pb-16"
      data-gallery={gallery ? 'open' : undefined}
      inert={gallery}
    >
      <header className="controls-header flex items-center justify-between gap-4 border-b border-line pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link
          to="/"
          className="inline-flex items-center gap-2 min-h-11 text-ink no-underline font-[650] tracking-[-0.025em]"
        >
          <Mark size={24} />
          {brand.name}
        </Link>
        <div className="flex items-center gap-2 sm:gap-5">
        <nav
          aria-label="Primary"
          className="controls-nav max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-40 max-sm:flex max-sm:border-t max-sm:border-line max-sm:bg-surface max-sm:pb-[env(safe-area-inset-bottom)] sm:flex sm:gap-5"
        >
          <Link to="/" className={navClass} activeOptions={{ exact: true }}>
            <Icon name="home" className="sm:hidden" />
            Home
          </Link>
          <Link to="/posts" className={navClass}>
            <Icon name="posts" className="sm:hidden" />
            Posts
          </Link>
        </nav>
        <HeaderMenu onOpenStyle={() => setGallery(true)} />
        </div>
      </header>
      <main className="pt-6 sm:pt-10">
        <Outlet />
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
