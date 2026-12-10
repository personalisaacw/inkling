import { describe, expect, it } from 'vitest';
import {
  type GoalContext,
  type GoalRow,
  type LocalDate,
  monthNav,
  pendingGoal,
  planGoalEdit,
  streak,
  summariseMonth,
  summariseWeek,
  targetFor,
} from '../../src/shared/goal';

function ctx(i: {
  today?: LocalDate;
  firstTracked: LocalDate;
  trackingStartDate?: LocalDate;
  goals: GoalRow[];
  perDay?: Record<LocalDate, number>;
}): GoalContext {
  return {
    counts: new Map(Object.entries(i.perDay ?? {})),
    goals: [...i.goals].sort((a, b) => a.effectiveWeek.localeCompare(b.effectiveWeek)),
    today: i.today ?? '2026-12-10',
    firstTracked: i.firstTracked,
    trackingStartDate: i.trackingStartDate ?? i.firstTracked,
  };
}

const g3: GoalRow[] = [{ effectiveWeek: '2026-11-16', target: 3 }];
const base = { firstTracked: '2026-11-16', goals: g3 };

describe('targetFor', () => {
  const goals: GoalRow[] = [
    { effectiveWeek: '2026-11-16', target: 3 },
    { effectiveWeek: '2026-12-14', target: 4 },
  ];
  it('picks the latest row at or before the week', () => {
    expect(targetFor('2026-12-07', goals)).toBe(3);
    expect(targetFor('2026-12-14', goals)).toBe(4);
  });
  it('is null before the first row', () => {
    expect(targetFor('2026-11-09', goals)).toBeNull();
  });
});

describe('summariseWeek status', () => {
  it('not_tracked even with posts', () => {
    const s = summariseWeek('2026-11-09', ctx({ ...base, perDay: { '2026-11-10': 2 } }));
    expect(s.status).toBe('not_tracked');
  });
  it('future', () => {
    expect(summariseWeek('2026-12-14', ctx(base)).status).toBe('future');
  });
  it('met and missed for finished weeks', () => {
    expect(summariseWeek('2026-11-23', ctx({ ...base, perDay: { '2026-11-24': 1, '2026-11-25': 1, '2026-11-26': 1 } })).status).toBe('met');
    expect(summariseWeek('2026-11-23', ctx({ ...base, perDay: { '2026-11-24': 1, '2026-11-25': 1 } })).status).toBe('missed');
  });
  it('current week is in_progress then met', () => {
    expect(summariseWeek('2026-12-07', ctx({ ...base, perDay: { '2026-12-07': 1, '2026-12-08': 1 } })).status).toBe('in_progress');
    expect(summariseWeek('2026-12-07', ctx({ ...base, perDay: { '2026-12-07': 1, '2026-12-08': 1, '2026-12-09': 1 } })).status).toBe('met');
  });
  it('no_goal when no row applies', () => {
    expect(summariseWeek('2026-11-23', ctx({ firstTracked: '2026-11-16', goals: [] })).status).toBe('no_goal');
  });
  it('counts several posts on one day', () => {
    const s = summariseWeek('2026-11-23', ctx({ ...base, perDay: { '2026-11-24': 3 } }));
    expect(s.status).toBe('met');
    expect(s.total).toBe(3);
    expect(s.target).toBe(3);
  });
  it('flags today and future days', () => {
    const s = summariseWeek('2026-12-07', ctx(base));
    expect(s.days[3].today).toBe(true);
    expect(s.days[4].future).toBe(true);
    expect(s.days[2].future).toBe(false);
    expect(s.days.every((d) => d.inMonth)).toBe(true);
  });
  it('marks days of untracked weeks as not tracked', () => {
    expect(summariseWeek('2026-11-09', ctx(base)).days[0].tracked).toBe(false);
    expect(summariseWeek('2026-11-16', ctx(base)).days[0].tracked).toBe(true);
  });
});

describe('streak', () => {
  const met = (w: LocalDate) => ({ [w]: 3 });
  const metWeeks = { ...met('2026-11-16'), ...met('2026-11-23'), ...met('2026-11-30') };
  it('counts finished met weeks, in-progress adds nothing', () => {
    expect(streak(ctx({ ...base, perDay: { ...metWeeks, '2026-12-07': 2 } }))).toBe(3);
  });
  it('adds the current week when met', () => {
    expect(streak(ctx({ ...base, perDay: { ...metWeeks, '2026-12-07': 3 } }))).toBe(4);
  });
  it('stops at a missed week', () => {
    expect(streak(ctx({ ...base, perDay: { '2026-11-16': 3, '2026-11-23': 2, '2026-11-30': 3, '2026-12-07': 2 } }))).toBe(1);
  });
  it('never counts a not-tracked week, even one with enough posts to meet the target', () => {
    // 2026-11-09 is before firstTracked and has 3 posts; it must not extend the streak.
    const c = ctx({ ...base, perDay: { '2026-11-09': 3, ...metWeeks, '2026-12-07': 2 } });
    expect(summariseWeek('2026-11-09', c).status).toBe('not_tracked');
    expect(streak(c)).toBe(3);
  });
  it('stops at a no-goal week', () => {
    const c = ctx({ firstTracked: '2026-11-16', goals: [{ effectiveWeek: '2026-11-23', target: 3 }], perDay: { ...metWeeks, '2026-12-07': 2 } });
    expect(streak(c)).toBe(2);
  });
  it('is 0 when nothing met', () => {
    expect(streak(ctx(base))).toBe(0);
  });
});

describe('summariseMonth', () => {
  const perDay = { '2026-11-16': 3, '2026-11-23': 3, '2026-11-30': 1, '2026-12-01': 5, '2026-11-02': 4 };
  it('lists every overlapping week', () => {
    const { weeks } = summariseMonth('2026-11', ctx({ ...base, perDay }));
    expect(weeks.map((w) => w.start)).toEqual(['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
    const last = weeks[5];
    expect(last.days[0].inMonth).toBe(true);
    expect(last.days[1].inMonth).toBe(false);
  });
  it('counts only month dates and Thursday-owned finished tracked goal weeks', () => {
    const { summary } = summariseMonth('2026-11', ctx({ ...base, perDay }));
    expect(summary.posts).toBe(4 + 3 + 3 + 1);
    expect(summary).toEqual({ posts: 11, weeksMet: 2, weeksCounted: 2 });
  });
  it('counts the 11-30 week in December', () => {
    const { summary } = summariseMonth('2026-12', ctx({ ...base, perDay: { ...perDay, '2026-11-30': 3 } }));
    expect(summary.weeksCounted).toBe(1);
    expect(summary.weeksMet).toBe(1);
  });
});

describe('monthNav', () => {
  it('navigates between earliest and current month', () => {
    const c = ctx({ ...base, firstTracked: '2026-11-16' });
    expect(monthNav('2026-12', c, '2026-11-12')).toEqual({ prev: '2026-11', next: null });
    expect(monthNav('2026-11', c, '2026-11-12')).toEqual({ prev: null, next: '2026-12' });
  });
  it('earliest is the earlier of earliestPost and firstTracked', () => {
    const c = ctx({ firstTracked: '2026-10-05', goals: [] });
    expect(monthNav('2026-11', c, '2026-11-12').prev).toBe('2026-10');
    expect(monthNav('2026-10', c, null).prev).toBeNull();
    const c2 = ctx({ firstTracked: '2026-11-16', goals: [] });
    expect(monthNav('2026-11', c2, '2026-09-01').prev).toBe('2026-10');
  });
  it('prev is also reachable back to the month tracking started, even when the first tracked week is later', () => {
    // Tracking starts Wed 28 Oct; the first tracked week is Mon 2 Nov.
    const c = ctx({ firstTracked: '2026-11-02', trackingStartDate: '2026-10-28', goals: [] });
    expect(monthNav('2026-11', c, null).prev).toBe('2026-10');
    expect(monthNav('2026-10', c, null).prev).toBeNull();
  });
});

describe('planGoalEdit', () => {
  it('first save in a tracked week', () => {
    expect(planGoalEdit(3, ctx({ firstTracked: '2026-11-16', goals: [] }))).toEqual({ upsert: { effectiveWeek: '2026-12-07', target: 3 }, deleteWeeks: [] });
  });
  it('first save in an untracked week', () => {
    expect(planGoalEdit(3, ctx({ firstTracked: '2026-12-14', goals: [] })).upsert).toEqual({ effectiveWeek: '2026-12-14', target: 3 });
  });
  it('later save takes effect next week', () => {
    expect(planGoalEdit(4, ctx(base))).toEqual({ upsert: { effectiveWeek: '2026-12-14', target: 4 }, deleteWeeks: [] });
  });
  it('second edit replaces the pending row', () => {
    const c = ctx({ ...base, goals: [...g3, { effectiveWeek: '2026-12-14', target: 4 }] });
    expect(planGoalEdit(5, c)).toEqual({ upsert: { effectiveWeek: '2026-12-14', target: 5 }, deleteWeeks: [] });
  });
  it('reverting to the current target cancels the pending row', () => {
    const c = ctx({ ...base, goals: [...g3, { effectiveWeek: '2026-12-14', target: 4 }] });
    expect(planGoalEdit(3, c)).toEqual({ upsert: null, deleteWeeks: ['2026-12-14'] });
  });
  it('same target with nothing pending is a no-op', () => {
    expect(planGoalEdit(3, ctx(base))).toEqual({ upsert: null, deleteWeeks: [] });
  });
});

describe('pendingGoal', () => {
  it('returns the future row', () => {
    const c = ctx({ ...base, goals: [...g3, { effectiveWeek: '2026-12-14', target: 4 }] });
    expect(pendingGoal(c)).toEqual({ target: 4, from: '2026-12-14' });
  });
  it('is null otherwise', () => {
    expect(pendingGoal(ctx(base))).toBeNull();
  });
});
