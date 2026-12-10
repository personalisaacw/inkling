import { addDays } from '../../shared/goal';
import type { DaySummary, GoalResponse, WeekSummary } from '../../shared/api-types';

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Formats a local ISO date from its parts, so no time zone can shift the day. */
function fmt(d: string, opts: Intl.DateTimeFormatOptions): string {
  const [y, m, day] = d.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, day)));
}

/** 'Mon 14 Dec' */
export function formatDay(d: string): string {
  const p = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const [y, m, day] = d.split('-').map(Number);
  const parts = Object.fromEntries(p.formatToParts(new Date(Date.UTC(y, m - 1, day))).map((x) => [x.type, x.value]));
  return `${parts.weekday} ${parts.day} ${parts.month}`;
}

/** 'December 2026' from 'YYYY-MM'. */
export function monthTitle(m: string): string {
  return fmt(`${m}-01`, { month: 'long', year: 'numeric' });
}

function dayMonth(d: string): string {
  return fmt(d, { day: 'numeric', month: 'long' });
}

export type SegmentsModel = { kind: 'segments'; filled: number; count: number; gapPx: 4 | 2 } | { kind: 'bar'; fraction: number };

/** Up to 7 goal segments (4px gap), up to 14 thinner ones (2px gap), a single bar above. */
export function segments(total: number, target: number): SegmentsModel {
  if (target > 14) return { kind: 'bar', fraction: Math.min(1, total / target) };
  return { kind: 'segments', filled: Math.min(total, target), count: target, gapPx: target > 7 ? 2 : 4 };
}

/** Up to 3 dots; above that, 2 dots plus an overflow count. */
export function dayDots(count: number): { dots: number; extra: number } {
  return count <= 3 ? { dots: count, extra: 0 } : { dots: 2, extra: count - 2 };
}

export interface TileDay {
  dayName: string;
  letter: string;
  dots: number;
  extra: number;
  future: boolean;
  today: boolean;
  aria: string;
}

interface TileBase {
  label: string;
  metric: string;
  unit: string;
  sub: string;
  pendingLine: string | null;
  days: TileDay[];
  aria: string;
  showCapsule: boolean;
}
export type TileModel =
  | (TileBase & { kind: 'no_goal' })
  | (TileBase & { kind: 'not_yet_tracked' })
  | (TileBase & { kind: 'active' });

function posts(n: number): string {
  return n === 0 ? 'no posts' : n === 1 ? '1 post' : `${n} posts`;
}

function tileDay(d: DaySummary, i: number): TileDay {
  const name = DAY_NAMES[i];
  return {
    dayName: name.slice(0, 3),
    letter: name[0],
    ...dayDots(d.count),
    future: d.future,
    today: d.today,
    aria: `${name}, ${posts(d.count)}`,
  };
}

export function streakText(streak: number): string {
  return streak === 0 ? 'No weeks met yet' : `${streak} ${streak === 1 ? 'week' : 'weeks'} met in a row`;
}

export function tileModel(g: GoalResponse): TileModel {
  const days = g.week.days.map(tileDay);
  const metric = String(g.week.total);
  const pendingLine = g.pending ? `${g.pending.target} from ${formatDay(g.pending.from)}` : null;
  const base = { metric, pendingLine, days };
  if (g.target === null && g.pending === null) {
    return { ...base, kind: 'no_goal', label: 'Weekly posting goal', unit: '', sub: "Set a target to see each week's count.", aria: `Posts this week: ${metric}. Set a target to see each week's count. Open calendar`, showCapsule: false };
  }
  if (g.week.status === 'not_tracked') {
    const sub = `Counting starts ${formatDay(g.firstTrackedWeek)}`;
    return { ...base, kind: 'not_yet_tracked', label: 'Posts this week', unit: 'posts', sub, aria: `Posts this week: ${metric}. ${sub}. Open calendar`, showCapsule: false };
  }
  const sub = streakText(g.streak);
  const unit = g.target === null ? 'posts' : `of ${g.target}`;
  const lead = g.target === null ? metric : `${metric} of ${g.target}`;
  return { ...base, kind: 'active', label: 'Posts this week', unit, sub, aria: `Posts this week: ${lead}. ${sub}. Open calendar`, showCapsule: g.target !== null };
}

export function capsuleModel(g: GoalResponse): { n: number; target: number; segments: SegmentsModel; aria: string } | null {
  const t = tileModel(g);
  if (!t.showCapsule || g.target === null) return null;
  const n = g.week.total;
  return { n, target: g.target, segments: segments(n, g.target), aria: `Posts this week: ${n} of ${g.target}. Open calendar` };
}

type Pill = 'Met' | 'Missed' | 'In progress' | 'Not tracked' | 'No goal';

export function weekResult(w: WeekSummary): { pill: Pill | null; text: string; short: string; aria: string } {
  const label = `Week of ${dayMonth(w.start)}`;
  const score = w.target === null ? '' : `${w.total} of ${w.target}`;
  const short = w.target === null ? '' : `${w.total}/${w.target}`;
  switch (w.status) {
    case 'met':
      return { pill: 'Met', text: score, short, aria: `${label}: met, ${score}` };
    case 'missed':
      return { pill: 'Missed', text: score, short, aria: `${label}: missed, ${score}` };
    case 'in_progress':
      return { pill: 'In progress', text: score, short, aria: `${label}: in progress, ${score}` };
    case 'not_tracked':
      return { pill: 'Not tracked', text: '', short: '', aria: `${label}: not tracked` };
    case 'no_goal':
      return { pill: 'No goal', text: '', short: '', aria: `${label}: no goal` };
    case 'future':
      return { pill: null, text: '', short: '', aria: `${label}: upcoming` };
  }
}

/** When a saved goal takes effect. `target` is the value being entered. */
export function sheetHelper(g: GoalResponse, target: number): string {
  if (g.target !== null && g.pending && target === g.target) return `Cancels the change to ${g.pending.target}.`;
  if (g.week.status === 'not_tracked') return `Applies from ${formatDay(g.firstTrackedWeek)}.`;
  if (g.target === null && g.pending === null) return 'Applies from this week.';
  const from = formatDay(addDays(g.week.start, 7));
  return g.target === null ? `Applies from ${from}.` : `Applies from ${from}. This week stays at ${g.target}.`;
}

/** "Tuesday 8 December, 2 posts" */
export function dayAria(d: DaySummary): string {
  const [y, m, day] = d.date.split('-').map(Number);
  const name = DAY_NAMES[(new Date(Date.UTC(y, m - 1, day)).getUTCDay() + 6) % 7];
  return `${name} ${dayMonth(d.date)}, ${posts(d.count)}`;
}

/** Ink tint step of a day cell: 0 posts, 1 post, 2 or more. */
export function tintOf(count: number): 0 | 1 | 2 {
  return count <= 0 ? 0 : count === 1 ? 1 : 2;
}

/** The calendar header button: "Goal 3 a week · 4 from Mon 14 Dec · Edit", or "Set goal". */
export function goalButtonLabel(g: GoalResponse): string {
  const pending = g.pending ? `${g.pending.target} from ${formatDay(g.pending.from)}` : null;
  if (g.target === null && pending === null) return 'Set goal';
  const head = g.target === null ? `Goal ${pending}` : `Goal ${g.target} a week${pending ? ` · ${pending}` : ''}`;
  return `${head} · Edit`;
}

/** The status in words, for the table view. */
export function weekStatusWords(w: WeekSummary): string {
  return weekResult(w).pill ?? 'Upcoming';
}
