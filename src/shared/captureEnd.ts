import { CAPTURE_END_MIN } from './schedule';

/**
 * Clamp a post's capture series to its 48 h life. The first capture at or after CAPTURE_END_MIN is the 48 h point
 * and is placed at exactly CAPTURE_END_MIN; every capture after it is dropped. New posts end at 2880.x, legacy
 * posts ran to 60 h; both read the same. Input must be sorted by age. Shared by the worker and the web so the two
 * cannot drift.
 */
export function clampToCaptureEnd<T extends { ageMin: number }>(points: T[]): T[] {
  const i = points.findIndex((p) => p.ageMin >= CAPTURE_END_MIN);
  if (i < 0) return points;
  const end = points[i];
  return [...points.slice(0, i), end.ageMin === CAPTURE_END_MIN ? end : { ...end, ageMin: CAPTURE_END_MIN }];
}
