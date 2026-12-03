const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
const DUE_TOLERANCE_MS = 15_000;

/** Capture interval for a media item of the given age (minutes); null if the age is negative. */
export function mediaIntervalMinutes(ageMin: number): 1 | 5 | 60 | 'final' | null {
  if (ageMin < 0) return null;
  if (ageMin < 60) return 1;
  if (ageMin < 720) return 5;
  if (ageMin < 3600) return 60;
  return 'final';
}

export function isDue(lastCapturedAt: number | null, intervalMin: number, now: number): boolean {
  if (lastCapturedAt === null) return true;
  return now - lastCapturedAt >= intervalMin * MIN_MS - DUE_TOLERANCE_MS;
}

export function accountIntervalMinutes(hotPostAgesMin: number[]): 1 | 5 {
  return hotPostAgesMin.some((a) => a >= 0 && a < 60) ? 1 : 5;
}

export function profileIntervalMinutes(hotPostAgesMin: number[]): 5 | 15 {
  return hotPostAgesMin.some((a) => a >= 0 && a < 60) ? 5 : 15;
}

/** Newest postedAt with age < 720 min, else `now` floored to the UTC hour. */
export function accountAnchor(posts: { postedAt: number }[], now: number): number {
  let best: number | null = null;
  for (const p of posts) {
    const age = (now - p.postedAt) / MIN_MS;
    if (age >= 0 && age < 720 && (best === null || p.postedAt > best)) best = p.postedAt;
  }
  return best ?? Math.floor(now / HOUR_MS) * HOUR_MS;
}

/** Comments poll interval for a media item of the given age (minutes); null before posting or once past hour 60. */
export function commentsIntervalMinutes(ageMin: number): 5 | 60 | null {
  if (ageMin < 0) return null;
  if (ageMin < 720) return 5;
  if (ageMin < 3600) return 60;
  return null;
}

/** Minutes to wait after the `step`-th blocking error in a row: 5, then 30, then 60. */
export function backoffMinutes(step: number): 5 | 30 | 60 {
  return step <= 1 ? 5 : step === 2 ? 30 : 60;
}
