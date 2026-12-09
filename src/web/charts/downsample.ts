/**
 * Pick at most `max` evenly spaced real points (no averaging), always keeping
 * the first and last. Short inputs come back unchanged.
 */
export function downsample<T extends { t: number }>(pts: T[], max: number): T[] {
  if (pts.length <= max || max < 2) return pts;
  const n = pts.length;
  const out: T[] = [];
  let prev = -1;
  for (let i = 0; i < max; i++) {
    const idx = Math.round((i * (n - 1)) / (max - 1));
    if (idx !== prev) out.push(pts[idx]);
    prev = idx;
  }
  return out;
}
