import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueue } from '../../src/web/swipe/queue';

function setup() {
  let t = 0;
  const yields: number[] = [];
  const q = createQueue({
    sliceMs: 8,
    resumeDelayMs: 300,
    now: () => t,
    yieldFn: () => {
      yields.push(t);
      return Promise.resolve();
    },
  });
  return { q, yields, advance: (ms: number) => (t += ms) };
}

describe('background queue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('runs jobs in FIFO order', async () => {
    const { q } = setup();
    const out: number[] = [];
    q.add(() => void out.push(1));
    q.add(() => void out.push(2));
    q.add(() => void out.push(3));
    await q.idle();
    expect(out).toEqual([1, 2, 3]);
  });

  it('a failing job does not stop the queue, and in dev it is logged, not swallowed', async () => {
    const { q } = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const out: number[] = [];
    q.add(() => {
      throw new Error('boom');
    });
    q.add(() => void out.push(2));
    await q.idle();
    expect(out).toEqual([2]);
    expect(err).toHaveBeenCalledWith('[swipe] background job failed', expect.objectContaining({ message: 'boom' }));
    err.mockRestore();
  });

  it('runs high priority before low', async () => {
    const { q } = setup();
    const out: string[] = [];
    q.add(() => void out.push('low1'), 'low');
    q.add(() => void out.push('high1'), 'high');
    q.add(() => void out.push('low2'));
    q.add(() => void out.push('high2'), 'high');
    await q.idle();
    expect(out).toEqual(['high1', 'high2', 'low1', 'low2']);
  });

  it('yields once a slice has used 8 ms, not before', async () => {
    const { q, yields, advance } = setup();
    const out: number[] = [];
    q.add(() => (advance(4), void out.push(1)));
    q.add(() => (advance(3), void out.push(2)));
    await q.idle();
    expect(yields).toEqual([]);
    q.add(() => (advance(8), void out.push(3)));
    q.add(() => void out.push(4));
    await q.idle();
    expect(out).toEqual([1, 2, 3, 4]);
    expect(yields.length).toBe(1);
  });

  it('awaits async jobs', async () => {
    const { q } = setup();
    const out: string[] = [];
    q.add(async () => {
      await Promise.resolve();
      out.push('a');
    });
    q.add(() => void out.push('b'));
    await q.idle();
    expect(out).toEqual(['a', 'b']);
  });

  it('keeps running after a job throws', async () => {
    const { q } = setup();
    const out: number[] = [];
    q.add(() => {
      throw new Error('boom');
    });
    q.add(() => void out.push(1));
    await q.idle();
    expect(out).toEqual([1]);
  });

  it('gestureStart stops further jobs, even mid-run', async () => {
    const { q } = setup();
    const out: number[] = [];
    q.add(() => (q.gestureStart(), void out.push(1)));
    q.add(() => void out.push(2));
    await vi.advanceTimersByTimeAsync(1000);
    expect(out).toEqual([1]);
    expect(q.paused).toBe(true);
  });

  it('does not start jobs added while paused', async () => {
    const { q } = setup();
    const out: number[] = [];
    q.gestureStart();
    q.add(() => void out.push(1));
    await vi.advanceTimersByTimeAsync(1000);
    expect(out).toEqual([]);
  });

  it('resumes only 300 ms after gestureEnd', async () => {
    const { q } = setup();
    const out: number[] = [];
    q.gestureStart();
    q.add(() => void out.push(1));
    q.gestureEnd();
    await vi.advanceTimersByTimeAsync(299);
    expect(out).toEqual([]);
    expect(q.paused).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(out).toEqual([1]);
    expect(q.paused).toBe(false);
  });

  it('a second gestureStart inside the 300 ms keeps it paused', async () => {
    const { q } = setup();
    const out: number[] = [];
    q.gestureStart();
    q.add(() => void out.push(1));
    q.gestureEnd();
    await vi.advanceTimersByTimeAsync(200);
    q.gestureStart();
    await vi.advanceTimersByTimeAsync(500);
    expect(out).toEqual([]);
    q.gestureEnd();
    await vi.advanceTimersByTimeAsync(299);
    expect(out).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(out).toEqual([1]);
  });

  it('idle() resolves when empty, and waits for a pause to end', async () => {
    const { q } = setup();
    await q.idle();
    q.gestureStart();
    q.add(() => {});
    let done = false;
    void q.idle().then(() => (done = true));
    q.gestureEnd();
    await vi.advanceTimersByTimeAsync(299);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });
});
