// Long-press recognition for the style switcher (DESIGN.md "Switching styles"). Pure, so it runs in Node tests.

export const HOLD_MS = 450;
export const CANCEL_PX = 8;
/** Phones show the hold feedback (the page shrinks) only after this long without moving; see useLongPress. */
export const PRESS_FEEDBACK_MS = 100;

export function pressState(elapsedMs: number, dist: number): 'pending' | 'fire' | 'cancel' {
  if (dist >= CANCEL_PX) return 'cancel';
  return elapsedMs >= HOLD_MS ? 'fire' : 'pending';
}

const INTERACTIVE =
  'a, button, input, select, textarea, label, [role=button], [role=group], [role=radio], [role=dialog], [contenteditable], canvas, svg, summary, [tabindex]:not([tabindex="-1"])';

/** True when a press starting on this element may become a long-press (nothing interactive in the way). */
export function isPressTarget(el: Element): boolean {
  return el.closest(INTERACTIVE) === null;
}
