// Where a touch starts decides who owns it (see arbiter.ts). This reads the DOM under the finger.
import type { StartKind } from './arbiter';

const CONTROLS = '[data-swipe-ignore], input, textarea, select, [contenteditable=""], [contenteditable="true"]';

/** pill = inside the pill nav; control = owns horizontal drags itself; content = the page. */
export function startKind(target: Element): StartKind {
  if (target.closest('.pill-nav')) return 'pill';
  if (target.closest(CONTROLS)) return 'control';
  // UISlider rule: only a touch that starts on the selected segment belongs to the control.
  const seg = target.closest('[data-swipe-seg]');
  if (seg) {
    const b = target.closest('button');
    if (b && seg.contains(b) && b.getAttribute('aria-pressed') === 'true') return 'control';
  }
  for (let el: Element | null = target; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') return 'control';
    }
  }
  return 'content';
}
