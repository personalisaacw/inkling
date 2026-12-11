import type { GoalMonthResponse, GoalResponse, GoalSaveBody } from '../shared/api-types';
import {
  buildContext,
  isValidTimeZone,
  localDate,
  monthNav,
  pendingGoal,
  planGoalEdit,
  streak,
  summariseMonth,
  summariseWeek,
  targetFor,
  weekStart,
  type GoalContext,
  type GoalRow,
} from '../shared/goal';

export interface LoadedGoal {
  ctx: GoalContext;
  timeZone: string | null;
  earliestPost: string | null;
  accountId: number | null;
}

/** The saved zone wins; otherwise the device zone if valid; otherwise UTC. */
export function resolveTimeZone(saved: string | null, tzParam: string | null): string {
  return saved ?? (tzParam && isValidTimeZone(tzParam) ? tzParam : 'UTC');
}

/** The saved zone wins; otherwise the device zone if valid; otherwise UTC. */
export async function loadGoalContext(
  db: D1Database,
  tzParam: string | null,
  now: number,
  forceTz?: string,
): Promise<LoadedGoal> {
  const acct = await db
    .prepare('SELECT id, created_at, time_zone FROM account ORDER BY id LIMIT 1')
    .first<{ id: number; created_at: number; time_zone: string | null }>();
  const timeZone = acct?.time_zone ?? null;
  const tz = forceTz ?? resolveTimeZone(timeZone, tzParam);
  if (!acct) {
    return {
      ctx: buildContext({ postTimes: [], goals: [], tz, trackingStart: now, now }),
      timeZone,
      earliestPost: null,
      accountId: null,
    };
  }
  const { results: posts } = await db
    .prepare('SELECT posted_at FROM media WHERE account_id = ?')
    .bind(acct.id)
    .all<{ posted_at: number }>();
  const { results: rows } = await db
    .prepare('SELECT effective_week, target FROM weekly_goal WHERE account_id = ? ORDER BY effective_week')
    .bind(acct.id)
    .all<{ effective_week: string; target: number }>();
  const postTimes = posts.map((p) => p.posted_at);
  const goals: GoalRow[] = rows.map((r) => ({ effectiveWeek: r.effective_week, target: r.target }));
  return {
    ctx: buildContext({ postTimes, goals, tz, trackingStart: acct.created_at, now }),
    timeZone,
    earliestPost: postTimes.length ? localDate(Math.min(...postTimes), tz) : null,
    accountId: acct.id,
  };
}

export function goalResponse(l: LoadedGoal): GoalResponse {
  const { ctx } = l;
  const current = weekStart(ctx.today);
  return {
    timeZone: l.timeZone,
    target: targetFor(current, ctx.goals),
    pending: pendingGoal(ctx),
    week: summariseWeek(current, ctx),
    streak: streak(ctx),
    firstTrackedWeek: ctx.firstTracked,
  };
}

export function goalMonthResponse(l: LoadedGoal, month: string): GoalMonthResponse {
  const { ctx } = l;
  const { weeks, summary } = summariseMonth(month, ctx);
  const { prev, next } = monthNav(month, ctx, l.earliestPost);
  return { month, weeks, summary, streak: streak(ctx), firstTrackedWeek: ctx.firstTracked, prev, next };
}

/** Returns false when there is no account row to save against. */
export async function saveGoal(db: D1Database, body: GoalSaveBody, now: number): Promise<boolean> {
  // Bucket in the zone being saved, not a previously saved one.
  const l = await loadGoalContext(db, null, now, body.timeZone);
  if (l.accountId === null) return false;
  const ctx = l.ctx;
  const plan = planGoalEdit(body.target, ctx);
  const stmts = [db.prepare('UPDATE account SET time_zone = ? WHERE id = ?').bind(body.timeZone, l.accountId)];
  for (const w of plan.deleteWeeks) {
    stmts.push(db.prepare('DELETE FROM weekly_goal WHERE account_id = ? AND effective_week = ?').bind(l.accountId, w));
  }
  if (plan.upsert) {
    stmts.push(
      db
        .prepare('INSERT OR REPLACE INTO weekly_goal (account_id, effective_week, target, set_at) VALUES (?, ?, ?, ?)')
        .bind(l.accountId, plan.upsert.effectiveWeek, plan.upsert.target, now),
    );
  }
  await db.batch(stmts);
  return true;
}
