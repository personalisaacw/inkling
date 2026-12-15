/**
 * Charts are created one at a time, each in its own task after a frame has been drawn: Home can mount a dozen at
 * once, and creating them back to back made one long frame. Charts on screen go first, in mount order. A chart below
 * the screen waits for an idle moment big enough to hold it and is drawn finished, with no draw-in. If it is scrolled
 * on screen while it waits, it is created at once (with its draw-in), idle room or not.
 */
import { backgroundQueue } from '../swipe/queue';
import type { BackgroundQueue } from '../swipe/queue';

export interface IdleDeadline {
  timeRemaining(): number;
  didTimeout: boolean;
}

export interface QueueDeps<E> {
  onScreen(el: E): boolean;
  raf(cb: () => void): void;
  timeout(cb: () => void, ms: number): void;
  idle(cb: (d: IdleDeadline) => void, timeoutMs: number): void;
  /** Clock in ms (default Date.now). */
  now?: () => number;
}

export interface Job<E> {
  el: E;
  run: (draw: boolean) => void;
}

/** Idle room needed to build one chart (about 20 ms at 4x CPU slowdown on a phone). */
export const IDLE_NEEDED_MS = 16;
/** After this long a waiting chart is built even if the page never goes idle (scrolling, running animations). */
export const IDLE_TIMEOUT_MS = 400;

export function createChartQueue<E>(deps: QueueDeps<E>) {
  const queue: Job<E>[] = [];
  let scheduled = false;
  let idlePending = false;
  const now = deps.now ?? Date.now;
  /** When the oldest waiting chart started waiting for idle time. Every re-ask carries what is left of the 400 ms: a page that never goes idle (a frame always pending) must not reset it. */
  let waitStart: number | null = null;

  const takeOnScreen = () => {
    const i = queue.findIndex((j) => deps.onScreen(j.el));
    return i >= 0 ? queue.splice(i, 1)[0] : null;
  };

  function schedule() {
    if (scheduled || queue.length === 0) return;
    scheduled = true;
    deps.raf(() =>
      deps.timeout(() => {
        scheduled = false;
        const job = takeOnScreen();
        if (job) {
          job.run(true);
          schedule();
        } else if (queue.length > 0) scheduleIdle();
      }, 0),
    );
  }

  function scheduleIdle() {
    if (idlePending) return;
    idlePending = true;
    waitStart ??= now();
    const left = Math.max(1, Math.ceil(IDLE_TIMEOUT_MS - (now() - waitStart)));
    deps.idle((d) => {
      idlePending = false;
      if (queue.length === 0) {
        waitStart = null;
        return;
      }
      const onScreen = takeOnScreen();
      if (onScreen) {
        waitStart = null;
        onScreen.run(true);
        return schedule();
      }
      const timedOut = d.didTimeout || now() - (waitStart ?? now()) >= IDLE_TIMEOUT_MS;
      if (d.timeRemaining() < IDLE_NEEDED_MS && !timedOut) return scheduleIdle();
      waitStart = null;
      queue.shift()?.run(false);
      schedule();
    }, left);
  }

  return {
    /** Looks again for a waiting chart that is now on screen (call it when the page scrolls). */
    poke: schedule,
    /** Adds a job; returns a cancel that drops it if it has not run yet. */
    enqueue(job: Job<E>): () => void {
      queue.push(job);
      schedule();
      return () => {
        const i = queue.indexOf(job);
        if (i >= 0) queue.splice(i, 1);
      };
    },
  };
}

function onScreen(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
}

/**
 * A chart is built (about 12 ms at 4x) only while no swipe is running or settling: during one the build waits in the
 * background queue, which resumes 300 ms after the gesture. Off phones the queue is never paused, so this is a no-op.
 * One chart build cannot be split (ECharts creates and lays out in a single call), so it runs as one queue job and is
 * a named exception to the 8 ms slice (research/perf branch: docs/perf/swipe-results.md); it never runs inside a gesture.
 */
const FREE_DEADLINE: IdleDeadline = { timeRemaining: () => IDLE_NEEDED_MS, didTimeout: false };

export function gestureAware(
  q: Pick<BackgroundQueue, 'paused' | 'add'>,
  base: Pick<QueueDeps<never>, 'timeout' | 'idle'>,
): Pick<QueueDeps<never>, 'timeout' | 'idle'> {
  const whenFree = (run: () => void) => {
    if (!q.paused) return run();
    q.add(run, 'low');
  };
  return {
    timeout: (cb, ms) => base.timeout(() => whenFree(cb), ms),
    idle: (cb, timeout) => base.idle((d) => (q.paused ? whenFree(() => cb(FREE_DEADLINE)) : cb(d)), timeout),
  };
}

const browserTimers: Pick<QueueDeps<never>, 'timeout' | 'idle'> = {
  timeout: (cb, ms) => void setTimeout(cb, ms),
  idle: (cb, timeout) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(cb, { timeout });
    else setTimeout(() => cb({ timeRemaining: () => IDLE_NEEDED_MS, didTimeout: false }), 50);
  },
};

export const chartQueue = createChartQueue<HTMLElement>({
  onScreen,
  raf: (cb) => void requestAnimationFrame(cb),
  ...gestureAware(backgroundQueue, browserTimers),
});

// A chart that waits for idle time is started on the next frame once a scroll brings it on screen.
if (typeof window !== 'undefined') window.addEventListener('scroll', () => chartQueue.poke(), { passive: true, capture: true });
