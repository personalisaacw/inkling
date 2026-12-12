// Staged warm-up of the neighbour pages, one small queue job per step so no step is longer than a frame's slack and a
// swipe never meets a cold page. Growth is the heavy one: its code chunk, its data, its React tree, then each chart.
// The queue is paused during a gesture and for 300 ms after it, so none of this runs under a finger.
import { growthDataCached, prefetchGrowth, storedGrowthRange } from '../growth/prefetchGrowth';
import { growthChunkLoaded, loadGrowthPage } from '../growth/growthChunk';
import { GROWTH_CHARTS, chartsReady, markChartReady } from '../growth/warmGate';
import { postsQuery } from '../api';
import { queryClient } from '../queryClient';
import type { Mode } from './arbiter';
import type { SwipeHandle } from './handle';
import { backgroundQueue, type Job } from './queue';

export type WarmStep = 'growth-chunk' | 'growth-data' | 'growth-tree' | 'growth-chart' | 'posts-underlay';

export function planWarmup(args: {
  activeTab: 0 | 1 | 2;
  mode: Mode;
  growthChunkLoaded: boolean;
  growthDataCached: boolean;
  postsReady: boolean;
}): WarmStep[] {
  const steps: WarmStep[] = [];
  // A cold post deep link: the list under the post comes first, so a back-swipe has something to reveal.
  if (args.mode === 'post' && !args.postsReady) steps.push('posts-underlay');
  // Growth is planned from every tab: a swipe that lands on it cold finishes the same steps at settle. A step whose
  // work is already done (the shell opened on Growth and mounted it whole) finds nothing to do when it runs.
  if (!args.growthChunkLoaded) steps.push('growth-chunk');
  if (!args.growthDataCached) steps.push('growth-data');
  steps.push('growth-tree');
  for (let i = 0; i < GROWTH_CHARTS; i++) steps.push('growth-chart');
  return steps;
}

/** What a step needs to know about the world, and how to do it. Injected so the plan and the queueing are testable. */
export interface WarmRuntime {
  add(job: Job, priority: 'high' | 'low'): void;
  state(): { growthChunkLoaded: boolean; growthDataCached: boolean; postsReady: boolean; treeMounted: boolean };
  /** Does one step. `index` is the chart's position for growth-chart. */
  run(step: WarmStep, index: number): Promise<void> | void;
}

/** The shell lends the warm-up the one thing only it can do: put Growth's tree on screen (committed before it returns). */
export interface WarmHost {
  mountGrowth(): void;
  growthMounted(): boolean;
}
let host: WarmHost | null = null;
export function setWarmHost(h: WarmHost | null): void {
  host = h;
}

/** A background step that waits on the network must not hold the queue for long. */
const NETWORK_WAIT_MS = 2000;
const bounded = (p: Promise<unknown>) => Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, NETWORK_WAIT_MS))]);

const defaultRuntime: WarmRuntime = {
  add: (job, priority) => backgroundQueue.add(job, priority),
  state: () => ({
    growthChunkLoaded: growthChunkLoaded(),
    growthDataCached: growthDataCached(queryClient, storedGrowthRange()),
    postsReady: queryClient.getQueryData(postsQuery().queryKey) !== undefined,
    treeMounted: host?.growthMounted() ?? false,
  }),
  async run(step, index) {
    switch (step) {
      case 'posts-underlay':
        return void (await bounded(queryClient.prefetchQuery(postsQuery())));
      case 'growth-chunk':
        return void (await bounded(loadGrowthPage()));
      case 'growth-data':
        return void (await bounded(prefetchGrowth(queryClient, storedGrowthRange())));
      case 'growth-tree':
        // Without the chunk the tree would suspend and mount later, outside any job: wait for the next settle.
        if (growthChunkLoaded()) host?.mountGrowth();
        return;
      case 'growth-chart':
        // A chart goes on a mounted tree, in order, one per job.
        if (host?.growthMounted() && chartsReady() >= index) markChartReady(index);
        return;
    }
  },
};

const pending = new Map<string, 'high' | 'low'>();

/**
 * Enqueues every step the plan still wants, each as its own job. Asking again while a step waits at the same or a
 * higher priority adds nothing; asking at 'high' (the shell does, when a slide settles) puts the rest ahead of the
 * background work. A step is safe to run twice: a repeat finds its work done.
 */
export function startWarmup(handle: Pick<SwipeHandle, 'activeIndex' | 'mode'>, rt: WarmRuntime = defaultRuntime, priority: 'high' | 'low' = 'low'): void {
  const s = rt.state();
  const plan = planWarmup({
    activeTab: handle.activeIndex() as 0 | 1 | 2,
    mode: handle.mode(),
    growthChunkLoaded: s.growthChunkLoaded,
    growthDataCached: s.growthDataCached,
    postsReady: s.postsReady,
  });
  let chart = 0;
  for (const step of plan) {
    const index = step === 'growth-chart' ? chart++ : 0;
    const id = `${step}#${index}`;
    const queued = pending.get(id);
    if (queued === 'high' || queued === priority) continue;
    pending.set(id, priority);
    rt.add(async () => {
      // A low job that a high one overtook finds its mark already cleared or re-set: only the matching mark clears.
      if (pending.get(id) === priority) pending.delete(id);
      await rt.run(step, index);
    }, priority);
  }
}

/** Test seam: forget what is queued. */
export function resetWarmup(): void {
  pending.clear();
}
