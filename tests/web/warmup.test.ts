import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GROWTH_CHARTS } from '../../src/web/growth/warmGate';
import { planWarmup, resetWarmup, startWarmup, type WarmRuntime } from '../../src/web/swipe/warmup';

const cold = { activeTab: 0 as const, mode: 'tabs' as const, growthChunkLoaded: false, growthDataCached: false, postsReady: true };
const charts = Array<string>(GROWTH_CHARTS).fill('growth-chart');

describe('planWarmup', () => {
  it('on Home, cold: chunk, data, tree, then one job per chart', () => {
    expect(GROWTH_CHARTS).toBeGreaterThanOrEqual(1);
    expect(planWarmup(cold)).toEqual(['growth-chunk', 'growth-data', 'growth-tree', ...charts]);
  });
  it('skips a chunk that is already loaded and data that is already cached', () => {
    expect(planWarmup({ ...cold, growthChunkLoaded: true })).toEqual(['growth-data', 'growth-tree', ...charts]);
    expect(planWarmup({ ...cold, growthChunkLoaded: true, growthDataCached: true })).toEqual(['growth-tree', ...charts]);
  });
  it('warms Growth from Posts too', () => {
    expect(planWarmup({ ...cold, activeTab: 1 })[0]).toBe('growth-chunk');
  });
  it('landing on Growth cold still plans the rest, to be finished at settle', () => {
    expect(planWarmup({ ...cold, activeTab: 2, growthChunkLoaded: true, growthDataCached: true })).toEqual(['growth-tree', ...charts]);
  });
  it('on a cold post deep link the Posts underlay comes first', () => {
    const plan = planWarmup({ ...cold, activeTab: 1, mode: 'post', postsReady: false });
    expect(plan).toEqual(['posts-underlay', 'growth-chunk', 'growth-data', 'growth-tree', ...charts]);
  });
  it('a post whose list is already cached has no underlay step', () => {
    expect(planWarmup({ ...cold, activeTab: 1, mode: 'post', postsReady: true })[0]).toBe('growth-chunk');
  });
});

describe('startWarmup', () => {
  const jobs: { job: () => void | Promise<void>; priority: string }[] = [];
  const ran: string[] = [];
  let rt: WarmRuntime;
  beforeEach(() => {
    resetWarmup();
    jobs.length = 0;
    ran.length = 0;
    rt = {
      add: (job, priority) => void jobs.push({ job, priority }),
      state: () => ({ growthChunkLoaded: false, growthDataCached: false, postsReady: true, treeMounted: false }),
      run: async (step) => void ran.push(step),
    };
  });
  const handle = (over: Partial<{ i: number; m: 'tabs' | 'post' }> = {}) =>
    ({ activeIndex: () => over.i ?? 0, mode: () => over.m ?? 'tabs' }) as never;

  it('enqueues each step as its own low-priority job, in order, and runs nothing itself', () => {
    startWarmup(handle(), rt);
    expect(jobs.map((j) => j.priority)).toEqual(Array(3 + GROWTH_CHARTS).fill('low'));
    expect(ran).toEqual([]);
  });
  it('each job runs exactly its own step', async () => {
    startWarmup(handle(), rt);
    for (const j of jobs) await j.job();
    expect(ran).toEqual(['growth-chunk', 'growth-data', 'growth-tree', ...charts]);
  });
  it('asking again before the jobs ran does not double up; asking at high priority re-queues ahead', () => {
    startWarmup(handle(), rt);
    const n = jobs.length;
    startWarmup(handle(), rt);
    expect(jobs.length).toBe(n);
    startWarmup(handle(), rt, 'high');
    expect(jobs.length).toBe(2 * n);
    expect(jobs.slice(n).every((j) => j.priority === 'high')).toBe(true);
  });
  it('a step that already ran can be asked for again (a failed chunk retries at the next settle)', async () => {
    startWarmup(handle(), rt);
    for (const j of jobs) await j.job();
    jobs.length = 0;
    startWarmup(handle(), rt, 'high');
    expect(jobs.length).toBe(3 + GROWTH_CHARTS);
  });
  it('posts-underlay is the first job on a cold post deep link', async () => {
    rt.state = () => ({ growthChunkLoaded: false, growthDataCached: false, postsReady: false, treeMounted: false });
    startWarmup(handle({ i: 1, m: 'post' }), rt);
    await jobs[0].job();
    expect(ran[0]).toBe('posts-underlay');
  });
});
