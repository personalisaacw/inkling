// Who owns a touch that starts in an edge zone. Pointer events run before touch events, so a chart cannot ask the
// controller "did you take this touch?" in its pointerdown: it asks where the touch is instead (same rule as startOwner).
import { startOwner } from './arbiter';
import { getSwipeHandle } from './handle';

/** The home-screen app (not a Safari tab): its edge zones belong to the swipe system. */
export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/** True when a touch at `clientX` starts an edge swipe (tab pager or back), so a scrubbing control must stay out of it. */
export function swipeOwnsEdge(clientX: number): boolean {
  const h = getSwipeHandle();
  if (!h) return false;
  // The same decision the controller makes at touchstart, for a touch on plain content.
  const o = startOwner({
    x: clientX,
    width: window.innerWidth,
    mode: h.mode(),
    start: 'content',
    standalone: isStandalone(),
    fullBack: false,
  });
  return (o.kind === 'pager' && o.edge !== null) || (o.kind === 'back' && o.edge);
}
