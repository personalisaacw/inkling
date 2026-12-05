// Pure maths for the spotlight proximity light (DESIGN.md "Spotlight behaviour").

export type Rect = { left: number; top: number; right: number; bottom: number };

/** Edge brightness from the cursor's distance to a tile: 1 at the tile, 0 at 110px or more. */
export const edgeStrength = (d: number): number => Math.max(0, 1 - d / 110) ** 1.4;

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Rises 20% of the gap per frame, falls 7%, so light fades out slower than it fades in. */
export const stepStrength = (current: number, target: number): number =>
  lerp(current, target, target > current ? 0.2 : 0.07);

/** Distance from a point to a rectangle; 0 inside. */
export const distToRect = (x: number, y: number, r: Rect): number =>
  Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));

export const isSettled = (a: number, b: number, eps = 0.001): boolean => Math.abs(a - b) <= eps;
