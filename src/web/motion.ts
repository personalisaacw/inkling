/** True when the user asked the OS for less motion. False without a window (SSR, unit tests). */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Shared-element names for the view transition into post detail: th (thumbnail), tt (title), vv (views). */
export function vtName(kind: 'th' | 'tt' | 'vv', postId: string): string {
  return `${kind}-${postId}`;
}

/**
 * Rows of a long list that carry view-transition names from the start. Every named element becomes its own
 * layer in the transition (three per row), and a few dozen of them cost a style recalculation on every frame of
 * the 420ms animation. The first rows cover everything on screen after a tab switch; the row you tap is named
 * the moment you tap it (`nameRowForMorph`), and again when you come back to the list.
 */
export const VT_ROWS = 12;
let morphPostId: string | null = null;

/** Rows the Posts screen renders in its first commit; the rest follow one frame later (they start below the screen). */
export const FIRST_ROWS = 12;

/** True when the row is in the first commit: a first row, the post you came back from (its morph target), or every row once the rest have followed. */
export function rowIsRendered(index: number, postId: string, all: boolean): boolean {
  return all || index < FIRST_ROWS || postId === morphPostId;
}

/** True when this row's shared elements should carry view-transition names in the render. */
export function rowIsNamed(index: number, postId: string): boolean {
  return index < VT_ROWS || postId === morphPostId;
}

/** Forget the opened row: once the whole list is rendered it needs no special first-commit treatment. */
export function clearMorphRow(): void {
  morphPostId = null;
}

/** Call from the row's click: names its shared elements (marked `data-vt`) before the transition captures the page. */
export function nameRowForMorph(row: HTMLElement, postId: string): void {
  morphPostId = postId;
  row.querySelectorAll<HTMLElement>('[data-vt]').forEach((el) => {
    el.style.viewTransitionName = el.dataset.vt ?? '';
  });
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
