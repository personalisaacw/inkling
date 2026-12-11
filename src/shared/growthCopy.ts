import { DAY_MS, type Comparison, type GrowthRange, type Moment, type PostRef, type PostType } from './growth';

const exact = new Intl.NumberFormat('en-US');
const MINUS = '−';

function n(v: number): string {
  return exact.format(v);
}

function plural(count: number, one: string): string {
  return `${n(count)} ${one}${count === 1 ? '' : 's'}`;
}

export function shortDate(t: number, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: tz }).format(t).replace(' ', '\u00A0');
}

function localDay(t: number, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(t);
}

const FIXED_PERIOD = {
  week: { days: 7, phrase: 'the past 7 days' },
  month: { days: 30, phrase: 'the past month' },
  '3months': { days: 90, phrase: 'the past 3 months' },
} as const;

export function periodPhrase(
  range: GrowthRange,
  rangeStartAt: number,
  firstPointAt: number,
  now: number,
  tz: string,
): string {
  if (range === 'all') return `since ${shortDate(rangeStartAt, tz)}`;
  const fixed = FIXED_PERIOD[range];
  if (firstPointAt > now - fixed.days * DAY_MS) return `since you started on ${shortDate(firstPointAt, tz)}`;
  return fixed.phrase;
}

/** "in the past month", but "since 13 Aug" (never "in since"). */
const inPeriod = (period: string): string => (period.startsWith('since') ? period : `in ${period}`);

export function headline(change: number, period: string): string {
  if (change > 0) return `You gained ${plural(change, 'follower')} ${inPeriod(period)}.`;
  if (change < 0) return `You lost ${plural(-change, 'follower')} ${inPeriod(period)}.`;
  return `Your follower count didn't change ${inPeriod(period)}.`;
}

export const noChangeYet = (period: string): string => `Not enough checks ${inPeriod(period)} to show a change yet.`;

export function gettingStarted(
  current: number,
  firstPointAt: number,
  now: number,
  tz: string,
): { title: string; body: string } {
  const sameDay = localDay(firstPointAt, tz) === localDay(now, tz);
  return {
    title: `You have ${plural(current, 'follower')}.`,
    body: `We started counting ${sameDay ? 'today' : 'yesterday'}. Check back tomorrow to see how you're growing and which posts stand out.`,
  };
}

const RANGE_WORD: Record<GrowthRange, string> = {
  week: 'week',
  month: 'month',
  '3months': '3 months',
  all: 'period',
};

export function chipText(c: Comparison, range: GrowthRange): string | null {
  if (c === null || range === 'all') return null;
  if (c.kind === 'learning') return `Learning what's usual for you · ${c.have} of ${c.need} days`;
  const lead = c.kind === 'more' ? 'More than' : c.kind === 'about' ? 'About' : 'Less than';
  return `${lead} a usual ${RANGE_WORD[range]}`;
}

const PLURAL: Record<PostType, string> = { reel: 'reels', post: 'posts', story: 'stories' };

export function momentText(m: Moment, posts: PostRef[], tz: string): string {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const group = m.postIds.map((id) => byId.get(id)).filter((p): p is PostRef => p !== undefined);
  const date = shortDate((group[0]?.postedAt ?? m.start), tz);
  const types = new Set<PostType>(group.map((p) => p.type));
  const many = (group.length > 0 ? group.length : m.postIds.length) >= 2;
  const type: PostType = types.size === 1 ? [...types][0] : 'post';
  const noun = many ? PLURAL[type] : type;
  return m.inProgress
    ? `so far, since your ${date} ${noun} went up`
    : `in the 2 days after your ${date} ${noun}`;
}

export function biggestNote(period: string): string {
  return `Your biggest jump ${inPeriod(period)}`;
}

export function homeHint(change7d: number | null, sinceStart: boolean): string | null {
  if (change7d === null) return null;
  const tail = sinceStart ? 'since you started' : 'in the past 7 days';
  if (change7d === 0) return `No change ${tail}`;
  return `${change7d > 0 ? '+' : MINUS}${n(Math.abs(change7d))} ${tail}`;
}

export function homeAria(current: number | null, change7d: number | null, sinceStart: boolean): string {
  if (current === null) return 'Followers. Open Growth';
  const tail = sinceStart ? 'since you started' : 'in the past 7 days';
  const base = `Followers: ${n(current)}`;
  if (change7d === null) return `${base}. Open Growth`;
  if (change7d === 0) return `${base}, no change ${tail}. Open Growth`;
  return `${base}, ${change7d > 0 ? 'up' : 'down'} ${n(Math.abs(change7d))} ${tail}. Open Growth`;
}

export function chartAria(_range: GrowthRange, period: string, from: number, to: number, postCount: number): string {
  const when = period.startsWith('since') ? period : `over ${period}`;
  return `Followers ${when}, from ${n(from)} to ${n(to)}, ${postCount} ${postCount === 1 ? 'post' : 'posts'} marked.`;
}

export const FOLLOWERS_NOW = 'followers now';

export const HOW_WE_KNOW =
  "We line up your follower count with when you posted. Instagram doesn't tell us who followed or why.";

export const NO_JUMPS = (period: string): string => `None of your posts ${inPeriod(period)} were followed by a jump.`;

export const SHEET = {
  title: 'How Growth works',
  sections: [
    {
      heading: 'How we know',
      body: 'Inkling checks your follower count every few minutes. When it goes up soon after you post, we show it here.',
    },
    {
      heading: "What we can't know",
      body: "Instagram doesn't say who followed because of which post, or who unfollowed. A jump after a post is a good sign, not proof. Every number is followers gained minus followers lost.",
    },
    {
      heading: 'What "usual" means',
      body: 'We compare with your own past weeks or months, never with other accounts. It appears once we have about three times the period recorded.',
    },
    {
      heading: 'Gaps',
      body: "If Inkling couldn't check for a while, that stretch is left blank, never guessed.",
    },
  ],
  rebuilt: (since: string) => ({
    heading: 'Rebuilt days',
    body: `Before Inkling started counting on ${since}, we rebuilt your history from Instagram's daily counts of follows and unfollows. These days are close, not exact.`,
  }),
};

export const REBUILT_LEGEND = "Dashed: rebuilt from Instagram's daily counts";

export const POSTS_LEGEND = '○ your posts';
export const TABLE_SHOW = 'Show as table';
export const TABLE_HIDE = 'Hide table';

/** What is shown while a point on the chart is being read: "on 25 Nov: 14,734 followers". */
export const readout = (when: string, count: string): string => `on ${when}: ${count}`;
