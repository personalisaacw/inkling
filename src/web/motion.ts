/** True when the user asked the OS for less motion. False without a window (SSR, unit tests). */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
