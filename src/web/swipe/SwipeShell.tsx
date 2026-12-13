// Phone layout for /, /posts, /growth and /posts/$id: the three tab pages stay mounted side by side (never hidden),
// the post sits over the Posts page. Everything that moves is written by ShellController, not by React.
import { Component, Fragment, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Outlet, useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { QueryError } from '../components/QueryError';
import { PostsPage } from '../routes/posts';
import { HomePage } from '../routes/index';
import { GrowthSkeleton } from '../growth/GrowthSkeleton';
import { loadGrowthPage, loadedGrowthPage } from '../growth/growthChunk';
import { markAllChartsReady } from '../growth/warmGate';
import { prefersReducedMotion } from '../motion';
import { NAV_TABS } from '../nav/pillNav';
import { TabContext, getActivity, isLive } from './activity';
import { attachSwipe } from './controller';
import { Frozen } from './freeze';
import { getSwipeHandle, setSwipeHandle } from './handle';
import { isStandalone } from './owned';
import { modeOf, tabOf } from './paths';
import type { Tab } from './scrollMemory';
import { backgroundQueue } from './queue';
import { exposeQueue } from './testHooks';
import { ShellController } from './shellController';
import { setWarmHost, startWarmup } from './warmup';

const LazyGrowth = lazy(() => loadGrowthPage().then((m) => ({ default: m.GrowthPage })));
/** Once the chunk has arrived the page renders directly, so mounting it in a warm-up job commits in that job. */
function GrowthSlot() {
  const Loaded = loadedGrowthPage();
  if (Loaded) return <Loaded />;
  return (
    <Suspense fallback={<GrowthSkeleton />}>
      <LazyGrowth />
    </Suspense>
  );
}

/**
 * On a phone the router's /growth match is never rendered, so its error boundary is bypassed: a Growth chunk that fails
 * to load would take the whole shell down. This keeps the failure inside the Growth page, with a retry that asks for
 * the chunk again (a failed load can be asked for again, growthChunk.ts).
 */
export class GrowthBoundary extends Component<{ children: React.ReactNode }, { error: Error | null; retrying: boolean; attempt: number }> {
  state = { error: null as Error | null, retrying: false, attempt: 0 };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  private retry = () => {
    this.setState({ retrying: true });
    loadGrowthPage().then(
      () => this.setState((s) => ({ error: null, retrying: false, attempt: s.attempt + 1 })),
      (error: Error) => this.setState({ error, retrying: false }),
    );
  };
  render() {
    if (this.state.error) return <QueryError error={this.state.error} onRetry={this.retry} retrying={this.state.retrying} />;
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}
const TABS: Tab[] = [0, 1, 2];
const POST_ROUTE = '/posts/$id';

/**
 * The path the shell shows. The router moves location.pathname at the tap, but its matches (what the outlet renders)
 * only inside the view transition's update. Entering or leaving a post waits for the matches, as the single outlet on
 * main does, so the transition captures what is on screen: switching on the URL alone put a second copy of the old tab
 * in the post layer within the tap (the morph then started from the copy), and on the way out removed the post before
 * the capture (no morph back). Until the matches agree, the shell keeps showing what it showed. Tab to tab follows the
 * URL as before (the pager's own slide, no transition).
 */
function useShownPath(): string {
  const shown = useRef<string | null>(null);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const ready = useRouterState({
    select: (s) => (modeOf(s.location.pathname) === 'post') === s.matches.some((m) => m.routeId === POST_ROUTE),
  });
  if (ready || shown.current === null) shown.current = path;
  return shown.current;
}

export function SwipeShell() {
  const pathname = useShownPath();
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
  // Growth (lazy, with the charting library) is warmed in small background steps (warmup.ts). Its tree mounts in one of
  // them and never during a gesture or slide; until then its page shows the Growth skeleton.
  const [growthOn, setGrowthOn] = useState(() => {
    const open = mode === 'tabs' && index === 2;
    // Opened on Growth: it mounts whole with the shell, chart included. (Initial only: a later tree mount keeps its
    // chart gated until the chart's own job.)
    if (open) markAllChartsReady();
    return open;
  });
  const growthOnRef = useRef(growthOn);
  growthOnRef.current = growthOn;
  useEffect(() => {
    setWarmHost({
      mountGrowth: () => {
        if (growthOnRef.current) return;
        growthOnRef.current = true;
        flushSync(() => setGrowthOn(true));
      },
      growthMounted: () => growthOnRef.current,
    });
    return () => setWarmHost(null);
  }, []);
  useEffect(() => {
    exposeQueue(backgroundQueue);
    const h = getSwipeHandle();
    if (h) startWarmup(h);
  }, []);
  const settled = useCallback(() => {
    const h = getSwipeHandle();
    if (h) startWarmup(h, undefined, 'high');
  }, []);

  // Stable elements: a page re-renders only for its own state and queries, never because the route changed.
  const pages = useMemo(
    () => [
      <HomePage key="home" />,
      <PostsPage key="posts" />,
      <GrowthBoundary key="growth">
        <GrowthSlot />
      </GrowthBoundary>,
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
      { navigate: (tab) => goto.current(tab), back: () => goBack.current(), settled, reducedMotion: prefersReducedMotion },
    );
    ctl.current = c;
    c.attach(mode, index);
    setSwipeHandle(c);
    // The router resets the window scroll after it renders a navigation; this runs after that and puts it back.
    const detachSwipe = attachSwipe(c, { standalone: isStandalone, reducedMotion: prefersReducedMotion });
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
                <Frozen frozen={!isLive(getActivity(), i)}>{i === 2 && !growthOn ? <GrowthSkeleton /> : pages[i]}</Frozen>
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
