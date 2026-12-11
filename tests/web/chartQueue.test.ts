import { describe, expect, it } from 'vitest';
import { createChartQueue, type IdleDeadline } from '../../src/web/charts/chartQueue';

type El = { visible: boolean };

function harness() {
  const frames: (() => void)[] = [];
  const timers: (() => void)[] = [];
  const idles: { cb: (d: IdleDeadline) => void; timeout: number }[] = [];
  const q = createChartQueue<El>({
    onScreen: (el) => el.visible,
    raf: (cb) => void frames.push(cb),
    timeout: (cb) => void timers.push(cb),
    idle: (cb, timeout) => void idles.push({ cb, timeout }),
  });
  const flushFrame = () => {
    frames.splice(0).forEach((f) => f());
    timers.splice(0).forEach((t) => t());
  };
  return { q, idles, flushFrame };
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
});
