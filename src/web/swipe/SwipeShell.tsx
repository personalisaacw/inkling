// Phone layout for /, /posts, /growth and /posts/$id: the three tab pages stay mounted side by side (never hidden),
// the post sits over the Posts page. Everything that moves is written by ShellController, not by React.
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { PostsPage } from '../routes/posts';
import { HomePage } from '../routes/index';
import { prefetchGrowth, storedGrowthRange } from '../growth/prefetchGrowth';
import { prefersReducedMotion } from '../motion';
import { queryClient } from '../queryClient';
import { NAV_TABS } from '../nav/pillNav';
import { TabContext, getActivity, isLive } from './activity';
import { attachSwipe } from './controller';
import { Frozen } from './freeze';
import { setSwipeHandle } from './handle';
import { isStandalone } from './owned';
import { modeOf, tabOf } from './paths';
import { backgroundQueue } from './queue';
import type { Tab } from './scrollMemory';
import { ShellController } from './shellController';

const GrowthPage = lazy(() => import('../growth/GrowthPage').then((m) => ({ default: m.GrowthPage })));
const TABS: Tab[] = [0, 1, 2];

export function SwipeShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  const navigate = useNavigate();
  const mode = modeOf(pathname);
  const index = tabOf(pathname);
  const clipRef = useRef<HTMLDivElement>(null);
  const revealRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<HTMLDivElement[]>([]);
  const postRef = useRef<HTMLDivElement>(null);
  const dimRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const ctl = useRef<ShellController | null>(null);
  // Only the screen shown when the shell mounts plays the staggered entrance.
  const firstTab = useRef<number>(mode === 'tabs' ? index : -1).current;
  // Growth (lazy, with the charting library) mounts at idle; a slide to it mounts it at once.
  const [growthOn, setGrowthOn] = useState(mode === 'tabs' && index === 2);
  const growthOnRef = useRef(growthOn);
  growthOnRef.current = growthOn;
  const ensureGrowth = useCallback(() => {
    if (growthOnRef.current) return;
    growthOnRef.current = true;
    prefetchGrowth(queryClient, storedGrowthRange());
    setGrowthOn(true);
  }, []);
  useEffect(() => {
    if (growthOnRef.current) return;
    backgroundQueue.add(ensureGrowth, 'low');
  }, [ensureGrowth]);

  // Stable elements: a page re-renders only for its own state and queries, never because the route changed.
  const pages = useMemo(
    () => [
      <HomePage key="home" />,
      <PostsPage key="posts" />,
      <Suspense key="growth" fallback={null}>
        <GrowthPage />
      </Suspense>,
    ],
    [],
  );

  const goto = useRef<(tab: Tab) => Promise<unknown> | void>(() => {});
  goto.current = (tab) => navigate({ to: NAV_TABS[tab].to, viewTransition: false, resetScroll: false });

  // What "← Posts" does (same route, same history entry), minus the view transition: the motion already happened.
  const goBack = useRef<() => Promise<unknown> | void>(() => {});
  goBack.current = () => navigate({ to: '/posts', viewTransition: false, resetScroll: false });

  useLayoutEffect(() => {
    const c = new ShellController(
      {
        clip: clipRef.current!,
        reveal: revealRef.current!,
        track: trackRef.current!,
        pages: pageRefs.current,
        root: clipRef.current!.closest<HTMLElement>('.page-root')!,
        post: () => postRef.current,
        dim: () => dimRef.current,
        shadow: () => shadowRef.current,
      },
      { navigate: (tab) => goto.current(tab), back: () => goBack.current(), ensureGrowth, reducedMotion: prefersReducedMotion },
    );
    ctl.current = c;
    c.attach(mode, index);
    setSwipeHandle(c);
    // The router resets the window scroll after it renders a navigation; this runs after that and puts it back.
    const detachSwipe = attachSwipe(
      c,
      { toTab: (tab) => void goto.current(tab as Tab), back: () => void goBack.current() },
      { standalone: isStandalone, reducedMotion: prefersReducedMotion },
    );
    const off = router.subscribe('onRendered', (e) => c.afterRender(e.fromLocation?.pathname === e.toLocation.pathname));
    return () => {
      off();
      detachSwipe();
      setSwipeHandle(null);
      c.detach();
      ctl.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one controller per mount; route changes go through routeChanged
  }, []);

  useLayoutEffect(() => {
    ctl.current?.routeChanged(mode, index);
  }, [mode, index]);

  return (
    <div ref={clipRef} className="swipe-clip" data-mode={mode}>
      <div ref={revealRef} className="swipe-reveal">
        <div ref={trackRef} className="swipe-track">
          {TABS.map((i) => (
            <div
              key={i}
              ref={(el) => void (el && (pageRefs.current[i] = el))}
              className="swipe-page"
              data-i={i}
              data-stagger={i === firstTab ? undefined : 'off'}
            >
              <TabContext.Provider value={i}>
                <Frozen frozen={!isLive(getActivity(), i)}>{i === 2 && !growthOn ? null : pages[i]}</Frozen>
              </TabContext.Provider>
            </div>
          ))}
        </div>
        {mode === 'post' ? <div ref={dimRef} className="swipe-dim" aria-hidden="true" /> : null}
      </div>
      {mode === 'post' ? (
        <>
          <div ref={postRef} className="swipe-post">
            <div ref={shadowRef} className="swipe-shadow" aria-hidden="true" />
            <Outlet />
          </div>
        </>
      ) : null}
    </div>
  );
}
