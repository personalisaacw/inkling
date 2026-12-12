// Follow-the-finger gestures for the phone shell. One arbiter decision per touch (arbiter.ts), then this controller
// writes the track's transform straight from the touch handler and hands the release to the shell's spring.
// Owners: the tab pager (tabs mode) and the back-swipe (post mode) share one lock/release flow; the shell animates.
import { decideLock, startOwner, type Mode, type Owner } from './arbiter';
import { startKind } from './classify';
import type { SwipeHandle } from './handle';
import { SWIPE } from './params';
import { backCommits, releaseVelocity, rubber, settleTarget, springZeta, type Sample } from './physics';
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
  /** The mode the touch started in: a route change under the finger ends it. */
  mode: Mode;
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
    if (!t || !target) return;
    const mode = handle.mode();
    const W = handle.width();
    const start = startKind(target);
    if (start === 'pill') return;
    const owner = startOwner({
      x: t.clientX,
      width: window.innerWidth,
      mode,
      start,
      standalone: opts.standalone(),
      fullBack: true,
    });
    if (owner.kind === 'none') return;
    // A post that is already leaving (a committed back-swipe waiting for the route) cannot be caught.
    const back = owner.kind === 'back';
    let caught: number | null = null;
    if (handle.sliding()) {
      caught = back ? handle.backGrab() : handle.grab();
      if (caught === null) return;
    }
    // iOS standalone: the system's history swipe starts in the left strip; cancelling the touchstart there stops it.
    const leftEdge = owner.kind === 'pager' ? owner.edge === 'left' : owner.edge;
    if (leftEdge && e.cancelable) e.preventDefault();
    backgroundQueue.gestureStart();
    // An edge touch (home-screen app) is very likely a swipe: its layers go to the compositor now, before the finger has
    // moved, so the first moving frame only writes a transform; a back-swipe also paints the list under the post. A touch
    // on the content is usually a scroll or a tap, which must not pay for layers it will not move, so it prepares nothing:
    // the browser sends no touchmove before its own slop, so the first move already is the lock and the swipe's first
    // frame does the work (beginMotion / beginBack). A scroll or a tap on an edge hands the layers back (release / end).
    const edgeTouch = owner.kind === 'back' && owner.edge;
    if (edgeTouch || (owner.kind === 'pager' && owner.edge !== null)) handle.prepare(edgeTouch);
    g = { id: t.identifier, owner, mode, x0: t.clientX, y0: t.clientY, lock: 'pending', anchor: 0, base: 0, index: 0, x: 0, samples: [{ t: e.timeStamp, x: t.clientX }] };
    // A touch during a settle catches the page where it is: the drag starts now, with nothing to decide.
    if (caught !== null) {
      g.lock = 'horizontal';
      g.base = g.x = caught;
      g.index = back ? 0 : nearest(caught, W);
    }
  };

  const onMove = (e: TouchEvent): void => {
    if (!g || g.lock === 'ignored') return;
    const t = finger(e, g.id);
    if (!t) return;
    // The route changed under the finger (history pop to a post, a slide of its own): this touch is not ours any more.
    if (handle.mode() !== g.mode || (handle.sliding() && g.lock === 'pending')) return end(true);
    const dx = t.clientX - g.x0;
    const dy = t.clientY - g.y0;
    g.samples.push({ t: e.timeStamp, x: t.clientX });
    if (g.samples.length > 8) g.samples.shift();
    const W = handle.width();
    if (g.lock === 'pending') {
      const lock = decideLock({ dx, dy, owner: g.owner, mode: g.mode });
      if (lock === 'pending') return;
      if (lock === 'vertical') {
        g.lock = 'ignored';
        release();
        return; // native scroll proceeds; the listener never calls preventDefault for it
      }
      const base = g.owner.kind === 'back' ? handle.backGrab() : handle.grab();
      if (base === null) {
        g.lock = 'ignored';
        release();
        return;
      }
      g.lock = 'horizontal';
      g.anchor = dx;
      g.base = base;
      g.index = g.owner.kind === 'back' ? 0 : nearest(base, W);
    }
    if (e.cancelable) e.preventDefault();
    if (g.owner.kind === 'back') {
      // Right follows the finger; left of where the post started stretches like the ends of the track.
      const raw = g.base + (dx - g.anchor);
      g.x = raw >= 0 ? Math.min(raw, W) : -rubber(-raw, SWIPE.rubber, W);
      handle.setBackX(g.x);
      return;
    }
    g.x = shown(g.base + (dx - g.anchor), W);
    handle.setTrackX(g.x);
  };

  const onEnd = (e: TouchEvent): void => {
    if (!g) return;
    const id = g.id;
    if (!Array.from(e.changedTouches).some((t) => t.identifier === id)) return;
    end(e.type === 'touchcancel', e.timeStamp);
  };

  /**
   * This touch is over without a motion of its own. The queue resumes unless a slide is running: that slide (tab or
   * back) holds the gesture open and ends it itself, 300 ms after it settles.
   */
  function release(): void {
    handle.unprepare();
    if (!handle.sliding()) backgroundQueue.gestureEnd();
  }

  /** The finger left the screen (or the system took it): spring to where the release says. */
  function end(cancelled: boolean, at = performance.now()): void {
    const cur = g;
    g = null;
    if (!cur) return;
    if (cur.lock === 'pending') return release();
    if (cur.lock === 'ignored') return void handle.unprepare();
    const W = handle.width();
    const v = cancelled ? 0 : releaseVelocity(cur.samples, at);
    if (cur.owner.kind === 'back') {
      if (!cancelled) suppressClick();
      handle.backTo(!cancelled && backCommits(cur.x, v, W), v * 1000, springZeta(v, opts.reducedMotion()));
      return;
    }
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
