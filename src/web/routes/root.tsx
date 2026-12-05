import { Link, Outlet, createRootRoute } from "@tanstack/react-router";
import { Icon } from "../components/Icon";
import { Mark } from "../components/brand/Mark";
import { usePosts } from "../api";
import { GlassBackdrop } from "../surface/GlassBackdrop";

// Tab bar below 640px (fixed, bottom); inline items in the header from 640px up.
const navClass =
  "flex flex-1 flex-col items-center justify-center gap-1 min-h-[var(--tabbar-h)] text-xs font-medium text-ink-2 no-underline border-t-2 border-transparent hover:text-ink data-[status=active]:text-ink data-[status=active]:border-signal " +
  "sm:flex-none sm:flex-row sm:inline-flex sm:gap-0 sm:min-h-11 sm:px-1 sm:text-sm sm:border-t-0 sm:border-b-2";

function Shell() {
  const posts = usePosts();
  return (
    <>
      <GlassBackdrop url={posts.data?.[0]?.thumbnailUrl ?? null} />
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-8 pb-16">
        <header className="flex items-center justify-between gap-4 border-b border-line pt-[max(0.5rem,env(safe-area-inset-top))]">
          <Link
            to="/"
            className="inline-flex items-center gap-2 min-h-11 text-ink no-underline font-[650] tracking-[-0.025em]"
          >
            <Mark size={24} />
            Inkling
          </Link>
          <nav
            aria-label="Primary"
            className="max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-40 max-sm:flex max-sm:border-t max-sm:border-line max-sm:bg-surface max-sm:pb-[env(safe-area-inset-bottom)] sm:flex sm:gap-5"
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
        </header>
        <main className="pt-6 sm:pt-10">
          <Outlet />
        </main>
      </div>
    </>
  );
}

export const rootRoute = createRootRoute({ component: Shell });
