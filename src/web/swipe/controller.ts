// Follow-the-finger gestures for the phone shell. One arbiter decision per touch (arbiter.ts), then this controller
// writes the track's transform straight from the touch handler and hands the release to the shell's spring.
// Owners: the tab pager today; a 'back' owner (post back-swipe) plugs into the same lock/release flow later.
import { decideLock, startOwner, type Owner } from './arbiter';
import { startKind } from './classify';
import type { SwipeHandle } from './handle';
import { SWIPE } from './params';
import { releaseVelocity, rubber, settleTarget, springZeta, type Sample } from './physics';
import { backgroundQueue } from './queue';

export interface SwipeNav {
  toTab(i: number): void;
  back(): void;
}
export interface SwipeOpts {
  standalone(): boolean;
  reducedMotion(): boolean;
}

interface Gesture {
  id: number;
  owner: Owner;
  x0: number;
  y0: number;
  lock: 'pending' | 'horizontal' | 'ignored';
  /** Finger dx at the moment of the lock: the page starts moving from here, so nothing jumps. */
  anchor: number;
  /** Track x at the lock (or at the catch). */
  base: number;
  /** The page nearest to the track when the drag began: the one a release is measured from. */
  index: number;
  /** The track's x as last written. */
  x: number;
  samples: Sample[];
}

const finger = (e: TouchEvent, id: number): Touch | undefined => {
  for (const t of Array.from(e.touches)) if (t.identifier === id) return t;
  return undefined;
};

export function attachSwipe(handle: SwipeHandle, _nav: SwipeNav, opts: SwipeOpts): () => void {
  let g: Gesture | null = null;
  /** Disarms the click suppressor of the last drag, if it is still armed. */
  let disarm: (() => void) | null = null;
  const nearest = (x: number, W: number) => Math.max(0, Math.min(2, Math.round(-x / W)));

  /** Rubber band past either end of the track (Home on the left, Growth on the right). */
  const shown = (raw: number, W: number): number => {
    if (raw > 0) return rubber(raw, SWIPE.rubber, W);
    if (raw < -2 * W) return -2 * W - rubber(-2 * W - raw, SWIPE.rubber, W);
    return raw;
  };

  const onStart = (e: TouchEvent): void => {
    // One finger at a time: a second finger never joins, replaces or releases the first.
    // A new touch means the drag is over and no click is coming for it: the next click is a real one.
    disarm?.();
    if (g || e.touches.length > 1) return;
    const t = e.changedTouches[0];
    const target = e.target instanceof Element ? e.target : null;
    if (!t || !target || handle.mode() !== 'tabs') return;
    const W = handle.width();
    const start = startKind(target);
    if (start === 'pill') return;
    const owner = startOwner({
      x: t.clientX,
      width: window.innerWidth,
      mode: 'tabs',
      start,
      standalone: opts.standalone(),
      fullBack: false,
    });
    if (owner.kind !== 'pager') return;
    // iOS standalone: the system's history swipe starts in the left strip; cancelling the touchstart there stops it.
    if (owner.edge === 'left' && e.cancelable) e.preventDefault();
    backgroundQueue.gestureStart();
    g = { id: t.identifier, owner, x0: t.clientX, y0: t.clientY, lock: 'pending', anchor: 0, base: 0, index: 0, x: 0, samples: [{ t: e.timeStamp, x: t.clientX }] };
    // A touch during a settle catches the page where it is: the drag starts now, with nothing to decide.
    if (handle.sliding()) {
      const x = handle.grab();
      g.lock = 'horizontal';
      g.base = g.x = x;
      g.index = nearest(x, W);
    }
  };

  const onMove = (e: TouchEvent): void => {
    if (!g || g.lock === 'ignored') return;
    const t = finger(e, g.id);
    if (!t) return;
    // The route changed under the finger (history pop to a post, a slide of its own): this touch is not ours any more.
    if (handle.mode() !== 'tabs' || (handle.sliding() && g.lock === 'pending')) return end(true);
    const dx = t.clientX - g.x0;
    const dy = t.clientY - g.y0;
    g.samples.push({ t: e.timeStamp, x: t.clientX });
    if (g.samples.length > 8) g.samples.shift();
    const W = handle.width();
    if (g.lock === 'pending') {
      const lock = decideLock({ dx, dy, owner: g.owner, mode: 'tabs' });
      if (lock === 'pending') return;
      if (lock === 'vertical') {
        g.lock = 'ignored';
        backgroundQueue.gestureEnd();
        return; // native scroll proceeds; the listener never calls preventDefault for it
      }
      g.lock = 'horizontal';
      g.anchor = dx;
      g.base = handle.grab();
      g.index = nearest(g.base, W);
    }
    if (e.cancelable) e.preventDefault();
    g.x = shown(g.base + (dx - g.anchor), W);
    handle.setTrackX(g.x);
  };

  const onEnd = (e: TouchEvent): void => {
    if (!g) return;
    const id = g.id;
    if (!Array.from(e.changedTouches).some((t) => t.identifier === id)) return;
    end(e.type === 'touchcancel', e.timeStamp);
  };

  /** The finger left the screen (or the system took it): spring to where the release says. */
  function end(cancelled: boolean, at = performance.now()): void {
    const cur = g;
    g = null;
    if (!cur) return;
    if (cur.lock === 'pending') return backgroundQueue.gestureEnd();
    if (cur.lock === 'ignored') return;
    const W = handle.width();
    const v = cancelled ? 0 : releaseVelocity(cur.samples, at);
    const offset = cur.x + cur.index * W;
    const target = cancelled ? cur.index : settleTarget({ offset, v, width: W, index: cur.index, count: 3 });
    if (!cancelled) suppressClick();
    handle.slideTo(target, v * 1000, springZeta(v, opts.reducedMotion()));
  }

  /** A drag ends over whatever is under the finger; it must not also be a tap on it. */
  function suppressClick(): void {
    const h = (ev: Event) => {
      ev.preventDefault();
      ev.stopPropagation();
      off();
    };
    const off = () => {
      clearTimeout(timer);
      window.removeEventListener('click', h, true);
      if (disarm === off) disarm = null;
    };
    disarm?.();
    disarm = off;
    const timer = window.setTimeout(off, 350);
    window.addEventListener('click', h, true);
  }

  const d = document;
  // touchstart is non-passive only where it may cancel the system's edge swipe; touchmove only cancels a locked drag.
  d.addEventListener('touchstart', onStart, { passive: !opts.standalone() });
  d.addEventListener('touchmove', onMove, { passive: false });
  d.addEventListener('touchend', onEnd);
  d.addEventListener('touchcancel', onEnd);
  return () => {
    d.removeEventListener('touchstart', onStart);
    d.removeEventListener('touchmove', onMove);
    d.removeEventListener('touchend', onEnd);
    d.removeEventListener('touchcancel', onEnd);
    disarm?.();
    g = null;
  };
}
