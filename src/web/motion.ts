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
  // Mounted inside a view transition: blocks that hold a shared element skip the entrance (see styles.css).
  // The mark stays on the container, so the entrance does not restart when the transition ends.
  if (typeof document !== 'undefined' && document.documentElement.hasAttribute('data-vt')) el.setAttribute('data-vt-arrival', '');
  setTimeout(() => el.setAttribute('data-staggered', ''), STAGGER_MS);
}

/** Marks <html data-vt> while a view transition runs, so entrances that would fight the morph can tell. */
export function trackViewTransitions(): void {
  if (typeof document === 'undefined' || !document.startViewTransition) return;
  const orig = document.startViewTransition.bind(document);
  const root = document.documentElement;
  document.startViewTransition = ((arg?: Parameters<typeof orig>[0]) => {
    root.setAttribute('data-vt', '');
    const t = orig(arg);
    const clear = () => root.removeAttribute('data-vt');
    void t.finished.then(clear, clear);
    return t;
  }) as typeof document.startViewTransition;
}
