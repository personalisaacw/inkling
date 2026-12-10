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

// ---- Rules ----

export type WeekStatus = 'not_tracked' | 'future' | 'no_goal' | 'in_progress' | 'met' | 'missed';

export interface GoalRow {
  effectiveWeek: LocalDate;
  target: number;
}

export interface DaySummary {
  date: LocalDate;
  count: number;
  future: boolean;
  today: boolean;
  tracked: boolean;
  /** True outside month views. */
  inMonth: boolean;
}

export interface WeekSummary {
  start: LocalDate;
  days: DaySummary[];
  total: number;
  target: number | null;
  status: WeekStatus;
}

export interface GoalContext {
  counts: Map<LocalDate, number>;
  goals: GoalRow[];
  today: LocalDate;
  firstTracked: LocalDate;
  /** The local date tracking began; may precede `firstTracked` (the first full week). */
  trackingStartDate: LocalDate;
}

export function buildContext(i: {
  postTimes: number[];
  goals: GoalRow[];
  tz: string;
  trackingStart: number;
  now: number;
}): GoalContext {
  return {
    counts: countByDay(i.postTimes, i.tz),
    goals: [...i.goals].sort((a, b) => a.effectiveWeek.localeCompare(b.effectiveWeek)),
    today: localDate(i.now, i.tz),
    firstTracked: firstTrackedWeek(i.trackingStart, i.tz),
    trackingStartDate: localDate(i.trackingStart, i.tz),
  };
}

/** The target in force for `week`: the row with the greatest effectiveWeek <= week, or null. */
export function targetFor(week: LocalDate, goals: GoalRow[]): number | null {
  let target: number | null = null;
  let best = '';
  for (const g of goals) {
    if (g.effectiveWeek <= week && g.effectiveWeek >= best) {
      best = g.effectiveWeek;
      target = g.target;
    }
  }
  return target;
}

export function summariseWeek(week: LocalDate, ctx: GoalContext, month?: string): WeekSummary {
  const tracked = week >= ctx.firstTracked;
  const days: DaySummary[] = [];
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays(week, i);
    const count = ctx.counts.get(date) ?? 0;
    total += count;
    days.push({
      date,
      count,
      future: date > ctx.today,
      today: date === ctx.today,
      tracked,
      inMonth: month === undefined ? true : date.startsWith(month),
    });
  }
  const target = targetFor(week, ctx.goals);
  const current = weekStart(ctx.today);
  let status: WeekStatus;
  if (!tracked) status = 'not_tracked';
  else if (week > ctx.today) status = 'future';
  else if (target === null) status = 'no_goal';
  else if (total >= target) status = 'met';
  else status = week === current ? 'in_progress' : 'missed';
  return { start: week, days, total, target, status };
}

/** Consecutive met weeks back from the last finished week, plus the current week if already met. */
export function streak(ctx: GoalContext): number {
  const thisWeek = weekStart(ctx.today);
  let n = 0;
  let w = addDays(thisWeek, -7);
  while (w >= ctx.firstTracked && summariseWeek(w, ctx).status === 'met') {
    n++;
    w = addDays(w, -7);
  }
  if (summariseWeek(thisWeek, ctx).status === 'met') n++;
  return n;
}

export function summariseMonth(
  month: string,
  ctx: GoalContext,
): { weeks: WeekSummary[]; summary: { posts: number; weeksMet: number; weeksCounted: number } } {
  const first = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const last = fromUtc(Date.UTC(y, m, 0));
  const weeks: WeekSummary[] = [];
  for (let w = weekStart(first); w <= weekStart(last); w = addDays(w, 7)) {
    weeks.push(summariseWeek(w, ctx, month));
  }
  let posts = 0;
  let weeksMet = 0;
  let weeksCounted = 0;
  const current = weekStart(ctx.today);
  for (const w of weeks) {
    for (const d of w.days) if (d.inMonth) posts += d.count;
    if (monthOfWeek(w.start) !== month || w.start >= current) continue;
    if (w.status === 'met' || w.status === 'missed') {
      weeksCounted++;
      if (w.status === 'met') weeksMet++;
    }
  }
  return { weeks, summary: { posts, weeksMet, weeksCounted } };
}

export function monthNav(
  month: string,
  ctx: GoalContext,
  earliestPost: LocalDate | null,
): { prev: string | null; next: string | null } {
  const current = ctx.today.slice(0, 7);
  let earliest = ctx.firstTracked.slice(0, 7);
  if (ctx.trackingStartDate.slice(0, 7) < earliest) earliest = ctx.trackingStartDate.slice(0, 7);
  if (earliestPost && earliestPost.slice(0, 7) < earliest) earliest = earliestPost.slice(0, 7);
  const shift = (mo: string, by: number) => {
    const [y, m] = mo.split('-').map(Number);
    return fromUtc(Date.UTC(y, m - 1 + by, 1)).slice(0, 7);
  };
  return {
    prev: month <= earliest ? null : shift(month, -1),
    next: month >= current ? null : shift(month, 1),
  };
}

export function pendingGoal(ctx: GoalContext): { target: number; from: LocalDate } | null {
  const current = weekStart(ctx.today);
  let pending: GoalRow | null = null;
  for (const g of ctx.goals) if (g.effectiveWeek > current) pending = g;
  return pending ? { target: pending.target, from: pending.effectiveWeek } : null;
}

export function planGoalEdit(
  target: number,
  ctx: GoalContext,
): { upsert: GoalRow | null; deleteWeeks: LocalDate[] } {
  const current = weekStart(ctx.today);
  const hasCurrent = ctx.goals.some((g) => g.effectiveWeek <= current);
  if (!hasCurrent) {
    const effectiveWeek = current >= ctx.firstTracked ? current : ctx.firstTracked;
    return {
      upsert: { effectiveWeek, target },
      deleteWeeks: ctx.goals.filter((g) => g.effectiveWeek !== effectiveWeek).map((g) => g.effectiveWeek),
    };
  }
  const next = addDays(current, 7);
  if (target === targetFor(current, ctx.goals)) {
    return { upsert: null, deleteWeeks: ctx.goals.some((g) => g.effectiveWeek === next) ? [next] : [] };
  }
  return { upsert: { effectiveWeek: next, target }, deleteWeeks: [] };
}
