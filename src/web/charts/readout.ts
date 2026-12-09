import type { Capture, ChartView, Gap } from '../../shared/viewsSeries';
import { formatEstimate } from '../format';

export type Readout =
  | { kind: 'idle-all'; views: number; ageMin: number; ratio: number | null }
  | { kind: 'idle-split'; nonFollowerPct: number | null; ageMin: number; follower: string; nonFollower: string }
  | { kind: 'point'; ageMin: number; t: number; views: number; follower: string; nonFollower: string; usual: number | null; note: string | null }
  | { kind: 'gap'; fromMin: number; toMin: number; a: number; b: number };

type UsualAt = (age: number) => number | null;

/** "42 min", "1 h", "6 h 30 min". */
export function formatAge(min: number): string {
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** The slot's resting state: the newest plotted capture. The caller passes at least one capture. */
export function idleReadout(view: ChartView, caps: Capture[], usualAt: UsualAt): Readout {
  const last = caps[caps.length - 1];
  if (!last) return { kind: 'idle-all', views: 0, ageMin: 0, ratio: null };
  if (view === 'split') {
    return {
      kind: 'idle-split',
      nonFollowerPct: last.nonFollower === null || last.views <= 0 ? null : Math.round((last.nonFollower / last.views) * 100),
      ageMin: last.ageMin,
      follower: formatEstimate(last.follower),
      nonFollower: formatEstimate(last.nonFollower),
    };
  }
  const usual = usualAt(last.ageMin);
  return { kind: 'idle-all', views: last.views, ageMin: last.ageMin, ratio: usual && usual > 0 ? last.views / usual : null };
}

function projectedNote(at: number | null, locale?: string): string {
  if (at === null) return 'Projected from the latest update';
  const time = new Date(at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  return `Projected from the ${time} update`;
}

export function pointReadout(view: ChartView, pt: Capture, usualAt: UsualAt, locale?: string): Readout {
  let note: string | null = null;
  if (pt.follower === null) note = 'No follower split yet';
  else if (pt.projected) note = projectedNote(pt.splitUpdateAt, locale);
  return {
    kind: 'point',
    ageMin: pt.ageMin,
    t: pt.t,
    views: pt.views,
    follower: formatEstimate(pt.follower),
    nonFollower: formatEstimate(pt.nonFollower),
    usual: view === 'all' ? usualAt(pt.ageMin) : null,
    note,
  };
}

/** Snaps to the nearest plotted capture, except strictly inside a past gap, where it returns the gap and its edges. */
export function nearest(caps: Capture[], ageMin: number, gaps: Gap[]): { cap: Capture } | { gap: Gap; a: Capture; b: Capture } {
  for (const gap of gaps) {
    if (gap.live || !(ageMin > gap.fromMin && ageMin < gap.toMin)) continue;
    const a = caps.find((c) => c.ageMin === gap.fromMin);
    const b = caps.find((c) => c.ageMin === gap.toMin);
    if (a && b) return { gap, a, b };
  }
  let best = caps[0];
  for (const c of caps) if (Math.abs(c.ageMin - ageMin) < Math.abs(best.ageMin - ageMin)) best = c;
  return { cap: best };
}
