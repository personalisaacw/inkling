import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const q = vi.hoisted(() => ({ gestureStart: vi.fn(), gestureEnd: vi.fn(), add: vi.fn(), idle: vi.fn(), paused: false }));
vi.mock('../../src/web/swipe/queue', () => ({ backgroundQueue: q }));

import { attachSwipe } from '../../src/web/swipe/controller';
import type { SwipeHandle } from '../../src/web/swipe/handle';

// A minimal DOM: just enough event plumbing for the controller's document listeners.
class FakeEl {
  parentElement = null;
  scrollWidth = 0;
  clientWidth = 0;
  closest() {
    return null;
  }
}
function touch(type: string, x: number, y: number, target: FakeEl, ts = 0) {
  const t = { identifier: 1, clientX: x, clientY: y };
  const e = new Event(type, { cancelable: true });
  const props = { touches: type === 'touchend' ? [] : [t], changedTouches: [t], target, timeStamp: ts };
  for (const [k, value] of Object.entries(props)) Object.defineProperty(e, k, { value });
  return e;
}

describe('gesture / queue balance (deferred item 3)', () => {
  let doc: EventTarget & { body: object };
  let sliding = false;
  let detach: () => void;
  const target = new FakeEl();
  const handle = (): SwipeHandle =>
    ({
      mode: () => 'tabs',
      width: () => 390,
      sliding: () => sliding,
      grab: () => 0,
      prepare: () => {},
      unprepare: () => {},
      setTrackX: () => {},
      slideTo: () => {},
    }) as unknown as SwipeHandle;

  beforeEach(() => {
    q.gestureStart.mockClear();
    q.gestureEnd.mockClear();
    sliding = false;
    doc = Object.assign(new EventTarget(), { body: {} });
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 390, setTimeout, clearTimeout }));
    vi.stubGlobal('Element', FakeEl);
    vi.stubGlobal('getComputedStyle', () => ({ overflowX: 'visible' }));
    detach = attachSwipe(handle(), { toTab: () => {}, back: () => {} }, { standalone: () => false, reducedMotion: () => false });
  });
  afterEach(() => {
    detach();
    vi.unstubAllGlobals();
  });

  it('a touch cut short by a slide that began under it does not unpause the queue while the slide runs', () => {
    doc.dispatchEvent(touch('touchstart', 200, 400, target));
    expect(q.gestureStart).toHaveBeenCalledTimes(1);
    sliding = true; // a pill slide / history pop started under the finger
    doc.dispatchEvent(touch('touchmove', 190, 400, target, 16));
    expect(q.gestureEnd).not.toHaveBeenCalled();
  });

  it('a plain touch that never locks releases the queue exactly once', () => {
    doc.dispatchEvent(touch('touchstart', 200, 400, target));
    doc.dispatchEvent(touch('touchend', 200, 400, target, 30));
    expect(q.gestureEnd).toHaveBeenCalledTimes(1);
  });

  it('a vertical lock releases the queue once and the touch end adds nothing', () => {
    doc.dispatchEvent(touch('touchstart', 200, 400, target));
    doc.dispatchEvent(touch('touchmove', 200, 430, target, 16));
    doc.dispatchEvent(touch('touchend', 200, 430, target, 30));
    expect(q.gestureEnd).toHaveBeenCalledTimes(1);
  });

  it('a horizontal release leaves the queue paused: the shell ends the gesture when the slide settles', () => {
    doc.dispatchEvent(touch('touchstart', 300, 400, target));
    doc.dispatchEvent(touch('touchmove', 250, 400, target, 16));
    doc.dispatchEvent(touch('touchmove', 150, 400, target, 32));
    doc.dispatchEvent(touch('touchend', 150, 400, target, 48));
    expect(q.gestureEnd).not.toHaveBeenCalled();
  });
});
