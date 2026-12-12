import { describe, expect, it } from 'vitest';
import { IDLE_NEEDED_MS, createChartQueue, gestureAware, type IdleDeadline } from '../../src/web/charts/chartQueue';

type El = { visible: boolean };

function harness() {
  let clock = 0;
  const frames: (() => void)[] = [];
  const timers: (() => void)[] = [];
  const idles: { cb: (d: IdleDeadline) => void; timeout: number }[] = [];
  const q = createChartQueue<El>({
    onScreen: (el) => el.visible,
    raf: (cb) => void frames.push(cb),
    timeout: (cb) => void timers.push(cb),
    idle: (cb, timeout) => void idles.push({ cb, timeout }),
    now: () => clock,
  });
  const flushFrame = () => {
    frames.splice(0).forEach((f) => f());
    timers.splice(0).forEach((t) => t());
  };
  return { q, idles, flushFrame, advance: (ms: number) => void (clock += ms) };
}

const busy: IdleDeadline = { timeRemaining: () => 0, didTimeout: false };
const roomy: IdleDeadline = { timeRemaining: () => 40, didTimeout: false };

describe('chart queue', () => {
  it('creates an on-screen chart one frame later, with its draw-in', () => {
    const { q, flushFrame } = harness();
    const ran: boolean[] = [];
    q.enqueue({ el: { visible: true }, run: (draw) => ran.push(draw) });
    expect(ran).toEqual([]);
    flushFrame();
    expect(ran).toEqual([true]);
  });

  it('creates one chart per task, on-screen ones first', () => {
    const { q, flushFrame } = harness();
    const ran: string[] = [];
    q.enqueue({ el: { visible: false }, run: () => ran.push('below') });
    q.enqueue({ el: { visible: true }, run: () => ran.push('a') });
    q.enqueue({ el: { visible: true }, run: () => ran.push('b') });
    flushFrame();
    expect(ran).toEqual(['a']);
    flushFrame();
    expect(ran).toEqual(['a', 'b']);
  });

  it('a below-screen chart waits for idle room and is drawn finished', () => {
    const { q, idles, flushFrame } = harness();
    const ran: boolean[] = [];
    q.enqueue({ el: { visible: false }, run: (draw) => ran.push(draw) });
    flushFrame();
    expect(idles).toHaveLength(1);
    idles.shift()!.cb(busy);
    expect(ran).toEqual([]);
    expect(idles).toHaveLength(1);
    idles.shift()!.cb(roomy);
    expect(ran).toEqual([false]);
  });

  it('asks for an idle callback with a timeout, so a busy page cannot starve it', () => {
    const { q, idles, flushFrame } = harness();
    q.enqueue({ el: { visible: false }, run: () => {} });
    flushFrame();
    expect(idles[0].timeout).toBeGreaterThan(0);
  });

  it('never asks for a zero idle timeout, even when under 1 ms of the wait remains', () => {
    const { q, idles, flushFrame, advance } = harness();
    q.enqueue({ el: { visible: false }, run: () => {} });
    flushFrame();
    const first = idles.shift()!;
    advance(399.5);
    first.cb(busy);
    expect(idles[0].timeout).toBeGreaterThanOrEqual(1);
  });

  it('a chart scrolled on screen while waiting draws in at once, even when the page is busy', () => {
    const { q, idles, flushFrame } = harness();
    const el: El = { visible: false };
    const ran: boolean[] = [];
    q.enqueue({ el, run: (draw) => ran.push(draw) });
    flushFrame();
    el.visible = true; // the user scrolled to it before an idle gap came
    idles.shift()!.cb(busy);
    flushFrame();
    expect(ran).toEqual([true]);
  });

  it('a scroll lets a waiting chart that is now on screen start in the next frame, without waiting for idle time', () => {
    const { q, flushFrame } = harness();
    const el: El = { visible: false };
    const ran: boolean[] = [];
    q.enqueue({ el, run: (draw) => ran.push(draw) });
    flushFrame(); // below the screen: now waiting for an idle gap
    el.visible = true;
    q.poke(); // what the scroll listener calls
    flushFrame();
    expect(ran).toEqual([true]);
  });

  it('a page that is never idle (a frame always pending) still builds a waiting chart after the timeout, not later', () => {
    const { q, idles, flushFrame, advance } = harness();
    const ran: boolean[] = [];
    q.enqueue({ el: { visible: false }, run: (draw) => ran.push(draw) });
    flushFrame();
    // Each idle slot is a few ms long and arrives before its own timeout, so didTimeout stays false.
    for (let t = 0; t < 300; t += 20) {
      advance(20);
      idles.shift()!.cb(busy);
    }
    expect(ran).toEqual([]);
    // Re-asking must carry the time already waited, not start a new 400 ms.
    expect(idles[0].timeout).toBeLessThanOrEqual(100);
    advance(100);
    idles.shift()!.cb(busy);
    expect(ran).toEqual([false]);
  });
});

describe('gestureAware (the production wrapper around the browser timers)', () => {
  const fake = () => {
    const added: (() => void)[] = [];
    const q = { paused: false, add: (job: () => void) => void added.push(job) };
    const timers: (() => void)[] = [];
    const idles: ((d: IdleDeadline) => void)[] = [];
    const g = gestureAware(q, { timeout: (cb) => void timers.push(cb), idle: (cb) => void idles.push(cb) });
    return { q, added, timers, idles, g };
  };

  it('runs the timeout callback at once when no gesture is running', () => {
    const { g, timers, added } = fake();
    let ran = 0;
    g.timeout(() => ran++, 0);
    timers[0]();
    expect(ran).toBe(1);
    expect(added).toHaveLength(0);
  });

  it('holds the timeout callback in the background queue while a gesture runs, and nothing builds meanwhile', () => {
    const { g, timers, added, q } = fake();
    q.paused = true;
    let ran = 0;
    g.timeout(() => ran++, 0);
    timers[0]();
    expect(ran).toBe(0);
    expect(added).toHaveLength(1);
    added[0]();
    expect(ran).toBe(1);
  });

  it('passes the real idle deadline through when free', () => {
    const { g, idles } = fake();
    const seen: IdleDeadline[] = [];
    g.idle((d) => seen.push(d), 400);
    const d: IdleDeadline = { timeRemaining: () => 3, didTimeout: false };
    idles[0](d);
    expect(seen).toEqual([d]);
  });

  it('defers an idle build made during a gesture and hands it a full-size deadline when the queue resumes', () => {
    const { g, idles, added, q } = fake();
    q.paused = true;
    const seen: IdleDeadline[] = [];
    g.idle((d) => seen.push(d), 400);
    idles[0]({ timeRemaining: () => 0, didTimeout: true });
    expect(seen).toHaveLength(0);
    expect(added).toHaveLength(1);
    added[0]();
    expect(seen).toHaveLength(1);
    expect(seen[0].timeRemaining()).toBeGreaterThanOrEqual(IDLE_NEEDED_MS);
    expect(seen[0].didTimeout).toBe(false);
  });
});
