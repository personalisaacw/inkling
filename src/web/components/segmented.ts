/** Next enabled index in `dir`, clamped (no wrap). Returns `from` when there is none. */
export function stepEnabled(disabled: boolean[], from: number, dir: 1 | -1): number {
  for (let i = from + dir; i >= 0 && i < disabled.length; i += dir) {
    if (!disabled[i]) return i;
  }
  return from;
}

/** Index of the enabled option whose centre is closest to `x`. Ties go to the lower index. */
export function nearestEnabled(centers: number[], disabled: boolean[], x: number): number {
  let best = -1;
  let bestDist = Infinity;
  centers.forEach((c, i) => {
    if (disabled[i]) return;
    const d = Math.abs(c - x);
    if (d < bestDist) {
      best = i;
      bestDist = d;
    }
  });
  return best;
}

export const HOLD_MS = 180;
export const DRAG_PX = 6;

/** Capture the pointer, returning false when the browser refuses (the pointer was already released or cancelled). */
export function tryCapture(el: { setPointerCapture(id: number): void }, id: number): boolean {
  try {
    el.setPointerCapture(id);
    return true;
  } catch {
    return false;
  }
}

/** A press becomes a drag after a hold or a small move. */
export function startsDrag(elapsedMs: number, dx: number): boolean {
  return elapsedMs >= HOLD_MS || Math.abs(dx) >= DRAG_PX;
}
