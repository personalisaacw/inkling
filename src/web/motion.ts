/** True when the user asked the OS for less motion. False without a window (SSR, unit tests). */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Shared-element names for the view transition into post detail: th (thumbnail), tt (title), vv (views). */
export function vtName(kind: 'th' | 'tt' | 'vv', postId: string): string {
  return `${kind}-${postId}`;
}

/** Longest entrance: 420ms plus up to 8 steps of 40ms, with a margin. */
export const STAGGER_MS = 900;

/**
 * Ref callback for a `.stagger` container: once the entrance has had time to play, flags it
 * `data-staggered` so children that arrive later (polling) never animate. Safe to call on every
 * render and under StrictMode: it arms each element once.
 */
export function armStagger(el: HTMLElement | null): void {
  if (!el || el.dataset.staggerArmed) return;
  el.dataset.staggerArmed = '1';
  setTimeout(() => el.setAttribute('data-staggered', ''), STAGGER_MS);
}
