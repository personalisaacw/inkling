// Gesture-aware background queue. iOS Safari has no requestIdleCallback or
// scheduler.yield, so we yield with MessageChannel and keep each slice short.
// Jobs must be small: a running job is never interrupted.
export type Job = () => void | Promise<void>;

export interface BackgroundQueue {
  add(job: Job, priority?: 'high' | 'low'): void;
  gestureStart(): void;
  gestureEnd(): void;
  idle(): Promise<void>;
  readonly paused: boolean;
}

export interface QueueOptions {
  sliceMs?: number;
  resumeDelayMs?: number;
  now?: () => number;
  yieldFn?: () => Promise<void>;
}

function defaultYield(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof MessageChannel === 'undefined') {
      setTimeout(resolve, 0);
      return;
    }
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.onmessage = null;
      ch.port1.close();
      ch.port2.close();
      resolve();
    };
    ch.port2.postMessage(0);
  });
}

export function createQueue(opts: QueueOptions = {}): BackgroundQueue {
  const sliceMs = opts.sliceMs ?? 8;
  const resumeDelayMs = opts.resumeDelayMs ?? 300;
  const now = opts.now ?? (() => performance.now());
  const yieldFn = opts.yieldFn ?? defaultYield;

  const high: Job[] = [];
  const low: Job[] = [];
  let gesturing = false;
  let resumeTimer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let scheduled = false;
  let waiters: Array<() => void> = [];

  const isPaused = () => gesturing || resumeTimer !== null;
  const next = () => high.shift() ?? low.shift();
  const empty = () => high.length === 0 && low.length === 0;

  function settleIdle() {
    if (running || scheduled || !empty() || isPaused()) return;
    const w = waiters;
    waiters = [];
    for (const r of w) r();
  }

  // Start in a microtask so jobs added in the same tick are ordered by priority.
  function schedule() {
    if (running || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      void pump();
    });
  }

  async function pump() {
    if (running) return;
    running = true;
    let sliceStart = now();
    try {
      while (!isPaused()) {
        const job = next();
        if (!job) break;
        try {
          await job();
        } catch (err) {
          // a failing background job must not stop the queue; in dev it is not silent either
          if (import.meta.env.DEV) console.error('[swipe] background job failed', err);
        }
        if (isPaused()) break;
        if (!empty() && now() - sliceStart >= sliceMs) {
          await yieldFn();
          sliceStart = now();
        }
      }
    } finally {
      running = false;
      settleIdle();
    }
  }

  return {
    add(job, priority = 'low') {
      (priority === 'high' ? high : low).push(job);
      if (!isPaused()) schedule();
    },
    gestureStart() {
      gesturing = true;
      if (resumeTimer !== null) {
        clearTimeout(resumeTimer);
        resumeTimer = null;
      }
    },
    gestureEnd() {
      if (!gesturing) return;
      gesturing = false;
      if (resumeTimer !== null) clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        resumeTimer = null;
        if (empty()) settleIdle();
        else schedule();
      }, resumeDelayMs);
    },
    idle() {
      if (!running && !scheduled && empty() && !isPaused()) return Promise.resolve();
      return new Promise<void>((resolve) => waiters.push(resolve));
    },
    get paused() {
      return isPaused();
    },
  };
}

let singleton: BackgroundQueue | null = null;
function get(): BackgroundQueue {
  return (singleton ??= createQueue());
}

// Lazy: nothing (timers, channels) is created until first use.
export const backgroundQueue: BackgroundQueue = {
  add: (job, priority) => get().add(job, priority),
  gestureStart: () => get().gestureStart(),
  gestureEnd: () => get().gestureEnd(),
  idle: () => get().idle(),
  get paused() {
    return get().paused;
  },
};
