import { Link, Outlet, createRootRoute } from '@tanstack/react-router';

const navClass =
  'inline-flex items-center min-h-11 px-1 text-sm font-medium text-ink-2 border-b-2 border-transparent hover:text-ink data-[status=active]:text-ink data-[status=active]:border-signal';

function Shell() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-8 pb-16">
      <header className="flex items-center justify-between gap-4 border-b border-line pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link to="/" className="font-semibold tracking-tight text-ink no-underline min-h-11 inline-flex items-center">
          Gram Dash
        </Link>
        <nav aria-label="Main" className="flex gap-5">
          <Link to="/" className={navClass} activeOptions={{ exact: true }}>
            Home
          </Link>
          <Link to="/posts" className={navClass}>
            Posts
          </Link>
        </nav>
      </header>
      <main className="pt-6 sm:pt-10">
        <Outlet />
      </main>
    </div>
  );
}

export const rootRoute = createRootRoute({ component: Shell });
