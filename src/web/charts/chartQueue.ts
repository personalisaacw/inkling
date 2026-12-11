/**
 * Charts are created one at a time, each in its own task after a frame has been drawn: Home can mount a dozen at
 * once, and creating them back to back made one long frame. Charts on screen go first, in mount order. A chart below
 * the screen waits for an idle moment big enough to hold it and is drawn finished, with no draw-in. If it is scrolled
 * on screen while it waits, it is created at once (with its draw-in), idle room or not.
 */
export interface IdleDeadline {
  timeRemaining(): number;
  didTimeout: boolean;
}

export interface QueueDeps<E> {
  onScreen(el: E): boolean;
  raf(cb: () => void): void;
  timeout(cb: () => void, ms: number): void;
  idle(cb: (d: IdleDeadline) => void, timeoutMs: number): void;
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
    deps.idle((d) => {
      idlePending = false;
      const onScreen = takeOnScreen();
      if (onScreen) {
        onScreen.run(true);
        return schedule();
      }
      if (d.timeRemaining() < IDLE_NEEDED_MS && !d.didTimeout) return scheduleIdle();
      queue.shift()?.run(false);
      schedule();
    }, IDLE_TIMEOUT_MS);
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

export const chartQueue = createChartQueue<HTMLElement>({
  onScreen,
  raf: (cb) => void requestAnimationFrame(cb),
  timeout: (cb, ms) => void setTimeout(cb, ms),
  idle: (cb, timeout) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(cb, { timeout });
    else setTimeout(() => cb({ timeRemaining: () => IDLE_NEEDED_MS, didTimeout: false }), 50);
  },
});

// A chart that waits for idle time is started on the next frame once a scroll brings it on screen.
if (typeof window !== 'undefined') window.addEventListener('scroll', () => chartQueue.poke(), { passive: true, capture: true });
