import { useEffect, useRef, type RefObject } from 'react';
import { HOLD_MS, PRESS_FEEDBACK_MS, isPressTarget, pressState } from './longPress';
import { isPhone } from '../swipe/usePhone';

/**
 * Long-press on the page background (or a non-interactive tile) inside the returned container ref.
 * While the press is pending the container carries data-pressing (CSS scales the page to .965).
 * Moving 8px, scrolling, or releasing before 450ms cancels; a native pointercancel (touch scroll) cancels too.
 */
export function useLongPress<T extends HTMLElement>(onFire: () => void): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const fire = useRef(onFire);
  fire.current = onFire;

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let timer = 0;
    // Phones: the hold feedback waits PRESS_FEEDBACK_MS. The feedback restyles the whole page (user-select is inherited)
    // and starts a scale and fade on <main>, which on a swipe or a scroll start is 10+ ms of work (at 4x) in the very
    // first frames of the gesture, and its undo costs the same again. A touch that moves within the delay never pays.
    let feedbackTimer = 0;
    let start: { x: number; y: number; t: number; id: number } | null = null;
    // True from a pending press until shortly after release, so touch devices don't open their context menu mid-hold.
    let guarding = false;
    let guardTimer = 0;
    // The long-press fired and the finger is still down. On lift the browser synthesises a click at the finger's
    // position, which would land on whatever the gallery put there (its backdrop or a preview). Swallow that one click.
    let fired = false;
    let swallowTimer = 0;
    const swallow = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
      stopSwallowing();
    };
    const stopSwallowing = () => {
      window.clearTimeout(swallowTimer);
      window.removeEventListener('click', swallow, true);
    };

    // The element under the finger: the press's no-selection / no-callout style goes on it alone. On the page root every
    // element inherited it, a ~790-element restyle when the feedback starts and again when it ends.
    let pressEl: Element | null = null;
    const cancel = () => {
      window.clearTimeout(timer);
      window.clearTimeout(feedbackTimer);
      start = null;
      delete root.dataset.pressing;
      pressEl?.removeAttribute('data-press-target');
      pressEl = null;
    };
    const down = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0 || !(e.target instanceof Element) || !isPressTarget(e.target)) return;
      cancel();
      stopSwallowing();
      fired = false;
      guarding = true;
      window.clearTimeout(guardTimer);
      start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
      pressEl = e.target;
      pressEl.setAttribute('data-press-target', '');
      if (isPhone()) feedbackTimer = window.setTimeout(() => void (start && (root.dataset.pressing = 'true')), PRESS_FEEDBACK_MS);
      else root.dataset.pressing = 'true';
      timer = window.setTimeout(() => {
        if (!start) return;
        cancel();
        fired = true;
        fire.current();
      }, HOLD_MS);
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (pressState(performance.now() - start.t, dist) === 'cancel') cancel();
    };
    const end = (e: PointerEvent) => {
      if (start && e.pointerId === start.id) cancel();
      if (fired) {
        fired = false;
        window.addEventListener('click', swallow, true);
        swallowTimer = window.setTimeout(stopSwallowing, 400);
      }
      if (guarding) {
        window.clearTimeout(guardTimer);
        guardTimer = window.setTimeout(() => (guarding = false), 400);
      }
    };
    const menu = (e: Event) => {
      if (guarding || start) e.preventDefault();
    };

    root.addEventListener('pointerdown', down);
    root.addEventListener('contextmenu', menu);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('scroll', cancel, { capture: true, passive: true });
    return () => {
      cancel();
      window.clearTimeout(guardTimer);
      stopSwallowing();
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('contextmenu', menu);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('scroll', cancel, { capture: true });
    };
  }, []);

  return ref;
}
