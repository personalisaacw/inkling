// The recent posts the demo seed creates. 'live' adds one brand-new post on top, for showcase shots taken mid-first-hour.
export type DemoScenario = 'default' | 'live';
export type PlanEntry = { ageH: number; seed: number; type: 'REELS' | 'FEED'; caption: string };

// Ages in hours; the newest (~30h) is still 'tracking', the rest are 'complete'.
const BASE_PLAN: readonly PlanEntry[] = [
  { ageH: 30, seed: 7, type: 'REELS', caption: 'Behind the scenes of this week’s shoot' },
  { ageH: 60, seed: 9, type: 'REELS', caption: '3 things I wish I knew before starting out' },
  { ageH: 4.5 * 24, seed: 14, type: 'FEED', caption: 'Sunday reset: slow morning, strong coffee' },
  { ageH: 6 * 24, seed: 21, type: 'REELS', caption: 'POV: Monday morning with a deadline' },
  { ageH: 8 * 24, seed: 5, type: 'FEED', caption: 'Quick tip that saved me hours this week' },
  { ageH: 10 * 24, seed: 11, type: 'REELS', caption: 'Day in my life as a full-time creator' },
  { ageH: 12 * 24, seed: 20, type: 'FEED', caption: 'New desk setup, same chaos' },
  { ageH: 13.5 * 24, seed: 13, type: 'REELS', caption: 'Testing the viral trend so you do not have to' },
  // SPLIT-GAP FIXTURE (demo-seed-9): Meta's account-level counts only start ~40 min after posting, so the split view
  // shows the striped "no split" band over the first 40 minutes and the one-time "Why the lines start late" hint.
  { ageH: 7 * 24, seed: 4, type: 'FEED', caption: 'Weekend market haul: what I actually bought' },
];

// Seed 15 breaks out (seed % 3 === 0), so the live card reads above "your usual".
const LIVE_POST: PlanEntry = { ageH: 0.6, seed: 15, type: 'REELS', caption: 'Golden hour edit, start to finish' };

export function demoPlan(scenario: DemoScenario): readonly PlanEntry[] {
  const base = BASE_PLAN.map((p, i) => ({ ...p, ageH: p.ageH + (i % 3) * 0.37 }));
  return scenario === 'live' ? [LIVE_POST, ...base] : base;
}
