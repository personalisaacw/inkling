/** A calendar date in the user's time zone, formatted YYYY-MM-DD. */
export type LocalDate = string;

const DAY_MS = 86_400_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    formatters.set(tz, f);
  }
  return f;
}

export function isValidTimeZone(tz: string): boolean {
  if (!tz) return false;
  try {
    formatterFor(tz);
    return true;
  } catch (e) {
    if (e instanceof RangeError) return false;
    throw e;
  }
}

/** The calendar date of instant `t` (ms) in zone `tz`. */
export function localDate(t: number, tz: string): LocalDate {
  return formatterFor(tz).format(new Date(t));
}

function toUtc(d: LocalDate): number {
  const [y, m, day] = d.split('-').map(Number);
  return Date.UTC(y, m - 1, day);
}

function fromUtc(ms: number): LocalDate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(d: LocalDate, n: number): LocalDate {
  return fromUtc(toUtc(d) + n * DAY_MS);
}

/** Monday = 0 ... Sunday = 6. */
export function weekday(d: LocalDate): number {
  return (new Date(toUtc(d)).getUTCDay() + 6) % 7;
}

export function weekStart(d: LocalDate): LocalDate {
  return addDays(d, -weekday(d));
}

/** The month ('YYYY-MM') a week belongs to: the month of its Thursday. */
export function monthOfWeek(monday: LocalDate): string {
  return addDays(monday, 3).slice(0, 7);
}

/** Monday of the first full week after tracking began (exact midnight Monday counts). */
export function firstTrackedWeek(trackingStart: number, tz: string): LocalDate {
  const d = localDate(trackingStart, tz);
  if (weekday(d) === 0 && localDate(trackingStart - 1, tz) !== d) return d;
  return addDays(weekStart(d), 7);
}

export function countByDay(postTimes: number[], tz: string): Map<LocalDate, number> {
  const counts = new Map<LocalDate, number>();
  for (const t of postTimes) {
    const d = localDate(t, tz);
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  return counts;
}
