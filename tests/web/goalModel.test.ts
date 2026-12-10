import { describe, expect, it } from 'vitest';
import type { DaySummary, GoalResponse, WeekSummary } from '../../src/shared/api-types';
import { addDays } from '../../src/shared/goal';
import {
  capsuleModel,
  dayAria,
  dayDots,
  goalButtonLabel,
  formatDay,
  monthTitle,
  segments,
  sheetHelper,
  tileModel,
  tintOf,
  weekResult,
  weekStatusWords,
} from '../../src/web/goal/goalModel';

function week(start: string, counts: number[], over: Partial<WeekSummary> = {}, todayIdx = 3): WeekSummary {
  const days: DaySummary[] = counts.map((count, i) => ({
    date: addDays(start, i),
    count,
    future: i > todayIdx,
    today: i === todayIdx,
    tracked: true,
    inMonth: true,
  }));
  return { start, days, total: counts.reduce((a, b) => a + b, 0), target: 3, status: 'in_progress', ...over };
}

function goal(over: Partial<GoalResponse> = {}, w: Partial<WeekSummary> = {}): GoalResponse {
  return {
    timeZone: 'America/Toronto',
    target: 3,
    pending: null,
    week: week('2026-12-07', [1, 2, 0, 0, 0, 0, 0], w),
    streak: 3,
    firstTrackedWeek: '2026-11-09',
    ...over,
  };
}

const BAD_COPY = /streak|great|keep going|don't break|!/i;

describe('formatting', () => {
  it('formats days and months without time-zone shifts', () => {
    expect(formatDay('2026-12-14')).toBe('Mon 14 Dec');
    expect(formatDay('2026-01-01')).toBe('Thu 1 Jan');
    expect(monthTitle('2026-11')).toBe('November 2026');
  });
});

describe('segments', () => {
  it('draws segments up to 14, a bar above', () => {
    expect(segments(2, 3)).toEqual({ kind: 'segments', filled: 2, count: 3, gapPx: 4 });
    expect(segments(5, 3)).toMatchObject({ filled: 3, count: 3 });
    expect(segments(4, 10)).toMatchObject({ gapPx: 2 });
    expect(segments(7, 21)).toEqual({ kind: 'bar', fraction: 1 / 3 });
    expect(segments(30, 21)).toEqual({ kind: 'bar', fraction: 1 });
  });
});

describe('dayDots', () => {
  it('shows up to 3 dots, then 2 plus an overflow count', () => {
    expect(dayDots(2)).toEqual({ dots: 2, extra: 0 });
    expect(dayDots(3)).toEqual({ dots: 3, extra: 0 });
    expect(dayDots(5)).toEqual({ dots: 2, extra: 3 });
  });
});

describe('tileModel', () => {
  it('describes an active goal', () => {
    const t = tileModel(goal());
    expect(t.kind).toBe('active');
    expect(t.metric).toBe('3');
    expect(t.unit).toBe('of 3');
    expect(t.sub).toBe('3 weeks met in a row');
    expect(t.showCapsule).toBe(true);
    expect(t.pendingLine).toBeNull();
    expect(t.days).toHaveLength(7);
  });
  it('uses the spec aria strings', () => {
    const g = goal({}, { total: 2 });
    const t = tileModel(g);
    expect(t.metric).toBe('2');
    expect(t.aria).toBe('Posts this week: 2 of 3. 3 weeks met in a row. Open calendar');
    expect(t.days[1].aria).toBe('Tuesday, 2 posts');
    expect(t.days[0].aria).toBe('Monday, 1 post');
    expect(t.days[2].aria).toBe('Wednesday, no posts');
    expect(t.days[3].today).toBe(true);
    expect(t.days[4].future).toBe(true);
    expect(t.days[0].letter).toBe('M');
    expect(t.days[0].dayName).toBe('Mon');
  });
  it('says no posts for an empty Monday', () => {
    const g = goal();
    g.week.days[0].count = 0;
    expect(tileModel(g).days[0].aria).toBe('Monday, no posts');
  });
  it('labels active and untracked tiles', () => {
    expect(tileModel(goal()).label).toBe('Posts this week');
    expect(tileModel(goal()).unit).toBe('of 3');
    expect(tileModel(goal({ target: null, pending: { target: 3, from: '2026-12-14' } }, { status: 'not_tracked' })).label).toBe('Posts this week');
  });
  it('words the streak', () => {
    expect(tileModel(goal({ streak: 0 })).sub).toBe('No weeks met yet');
    expect(tileModel(goal({ streak: 1 })).sub).toBe('1 week met in a row');
  });
  it('shows a pending change', () => {
    expect(tileModel(goal({ pending: { target: 4, from: '2026-12-14' } })).pendingLine).toBe('4 from Mon 14 Dec');
  });
  it('handles no goal', () => {
    const t = tileModel(goal({ target: null }, { target: null, status: 'no_goal' }));
    expect(t.kind).toBe('no_goal');
    expect(t.label).toBe('Weekly posting goal');
    expect(t.unit).toBe('');
    expect(t.sub).toBe("Set a target to see each week's count.");
    expect(t.showCapsule).toBe(false);
  });
  it('handles a first goal in an untracked week', () => {
    const t = tileModel(
      goal(
        { target: null, pending: { target: 3, from: '2026-12-14' }, firstTrackedWeek: '2026-12-14' },
        { target: null, status: 'not_tracked' },
      ),
    );
    expect(t.kind).toBe('not_yet_tracked');
    expect(t.sub).toBe('Counting starts Mon 14 Dec');
    expect(t.showCapsule).toBe(false);
  });
});

describe('capsuleModel', () => {
  it('is null without a goal and describes an active one', () => {
    expect(capsuleModel(goal({ target: null }, { target: null, status: 'no_goal' }))).toBeNull();
    const c = capsuleModel(goal({}, { total: 2 }))!;
    expect(c.n).toBe(2);
    expect(c.target).toBe(3);
    expect(c.aria).toBe('Posts this week: 2 of 3. Open calendar');
    expect(c.segments).toEqual({ kind: 'segments', filled: 2, count: 3, gapPx: 4 });
  });
});

describe('weekResult', () => {
  const w = (status: WeekSummary['status'], total: number, target: number | null) =>
    week('2026-11-16', [1, 1, 1, 1, 0, 0, 0], { status, total, target });
  it('maps statuses to pills and copy', () => {
    expect(weekResult(w('met', 4, 3))).toEqual({
      pill: 'Met',
      text: '4 of 3',
      short: '4/3',
      aria: 'Week of 16 November: met, 4 of 3',
    });
    expect(weekResult(w('missed', 1, 3)).aria).toBe('Week of 16 November: missed, 1 of 3');
    expect(weekResult(w('in_progress', 2, 3)).pill).toBe('In progress');
    expect(weekResult(week('2026-12-07', [1, 1, 0, 0, 0, 0, 0], { status: 'in_progress', total: 2, target: 3 })).aria).toBe('Week of 7 December: in progress, 2 of 3');
    const nt = weekResult(week('2026-11-02', [0, 0, 0, 0, 0, 0, 0], { status: 'not_tracked', total: 0, target: null }));
    expect(nt).toMatchObject({ pill: 'Not tracked', text: '' });
    expect(nt.aria).toBe('Week of 2 November: not tracked');
    expect(weekResult(w('no_goal', 2, null)).pill).toBe('No goal');
    expect(weekResult(w('no_goal', 2, null)).aria).toBe('Week of 16 November: no goal');
    const f = weekResult(w('future', 0, 3));
    expect(f.pill).toBeNull();
    expect(f.aria).toBe('Week of 16 November: upcoming');
  });
});

describe('sheetHelper', () => {
  it('explains when the goal applies', () => {
    expect(sheetHelper(goal({ target: null }, { target: null, status: 'no_goal' }), 3)).toBe('Applies from this week.');
    expect(
      sheetHelper(
        goal({ target: null, pending: { target: 3, from: '2026-12-14' }, firstTrackedWeek: '2026-12-14' }, { target: null, status: 'not_tracked' }),
        3,
      ),
    ).toBe('Applies from Mon 14 Dec.');
    expect(sheetHelper(goal(), 4)).toBe('Applies from Mon 14 Dec. This week stays at 3.');
  });

  it('says so when the entered value cancels a pending change', () => {
    const g = goal({ target: 3, pending: { target: 4, from: '2026-12-14' } });
    expect(sheetHelper(g, 3)).toBe('Cancels the change to 4.');
    expect(sheetHelper(g, 4)).toBe('Applies from Mon 14 Dec. This week stays at 3.');
    expect(sheetHelper(goal({ pending: null }), 3)).not.toMatch(/Cancels/);
  });
});

describe('copy guard', () => {
  it('never produces forbidden words', () => {
    const fixtures = [
      goal(),
      goal({ streak: 0 }),
      goal({ streak: 1, pending: { target: 4, from: '2026-12-14' } }),
      goal({ target: null }, { target: null, status: 'no_goal' }),
      goal({ target: null, pending: { target: 3, from: '2026-12-14' }, firstTrackedWeek: '2026-12-14' }, { target: null, status: 'not_tracked' }),
    ];
    const strings: string[] = [];
    for (const g of fixtures) {
      const t = tileModel(g);
      strings.push(t.metric, t.unit, t.sub, t.aria, t.pendingLine ?? '', sheetHelper(g, 4), ...t.days.map((d) => d.aria));
      strings.push(capsuleModel(g)?.aria ?? '');
    }
    for (const s of ['met', 'missed', 'in_progress', 'not_tracked', 'no_goal', 'future'] as const) {
      const r = weekResult(week('2026-11-16', [1, 0, 0, 0, 0, 0, 0], { status: s, total: 4, target: 3 }));
      strings.push(r.pill ?? '', r.text, r.short, r.aria);
    }
    for (const s of strings) expect(s).not.toMatch(BAD_COPY);
  });
});

describe('calendar helpers', () => {
  const d = (count: number): DaySummary => ({ date: '2026-12-08', count, future: false, today: false, tracked: true, inMonth: true });
  it('dayAria names the day and the count', () => {
    expect(dayAria(d(2))).toBe('Tuesday 8 December, 2 posts');
    expect(dayAria(d(1))).toBe('Tuesday 8 December, 1 post');
    expect(dayAria(d(0))).toBe('Tuesday 8 December, no posts');
  });
  it('tintOf buckets 0, 1 and 2+', () => {
    expect([0, 1, 2, 5].map(tintOf)).toEqual([0, 1, 2, 2]);
  });
  it('goalButtonLabel covers set, pending and none', () => {
    expect(goalButtonLabel(goal())).toBe('Goal 3 a week · Edit');
    expect(goalButtonLabel(goal({ pending: { target: 4, from: '2026-12-14' } }))).toBe('Goal 3 a week · 4 from Mon 14 Dec · Edit');
    expect(goalButtonLabel(goal({ target: null }))).toBe('Set goal');
  });
  it('weekStatusWords gives words for every status', () => {
    const words = (status: WeekSummary['status']) => weekStatusWords(week('2026-12-07', [0, 0, 0, 0, 0, 0, 0], { status }));
    expect(words('met')).toBe('Met');
    expect(words('in_progress')).toBe('In progress');
    expect(words('future')).toBe('Upcoming');
    expect(words('no_goal')).toBe('No goal');
  });
});
