import type { MetaUpdate, SplitSource } from '../../shared/types';

const MIN_MS = 60_000;
/** The API only reads account snapshots up to this long after posting, so "silent for N min" cannot count past it. */
const SPLIT_WINDOW_MIN = 120;

export type SplitMix = { measured: number; projected: number; none: number; unavailable: number };
export type SplitBadge = 'Measured' | 'Projected' | 'No split yet' | 'Split unavailable';
export type SplitTone = 'signal' | 'neutral' | 'warn';

/** Clock time in the viewer's zone, e.g. "9:49 PM". */
export function clockTime(t: number): string {
  return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

const pct = (share: number | null) => `${Math.round((share ?? 0) * 100)}%`;
const num = (n: number) => Math.round(n).toLocaleString('en-US');

export const BADGE_TEXT: Record<SplitSource, SplitBadge> = {
  measured: 'Measured',
  projected: 'Projected',
  none: 'No split yet',
  unavailable: 'Split unavailable',
};
export const BADGE_TONE: Record<SplitSource, SplitTone> = { measured: 'signal', projected: 'neutral', none: 'neutral', unavailable: 'warn' };

/** Badge look per tone (shared by the post chart's table and the Home chart's hover box). */
export const BADGE_CLASS: Record<SplitTone, string> = {
  signal: 'bg-signal-soft text-signal-text',
  neutral: 'bg-ink/8 text-ink-2',
  warn: 'bg-warn/14 text-warn',
};

/** `~` when any minute of the step is projected (so for mixed steps too). */
export const splitTilde = (p: { mix: SplitMix }) => (p.mix.projected > 0 ? '~' : '');

/** Spec 6.1 copy for the source line of the hover box (and the table's Split column). */
export function splitSourceText(input: {
  postedAt: number;
  split: SplitSource | 'mixed';
  mix?: SplitMix;
  splitUpdateAt: number | null;
  updates: MetaUpdate[];
  now: number;
}): { badge: SplitBadge | null; badgeTone: SplitTone | null; headline: string; note: string } {
  const { postedAt, split, mix, splitUpdateAt, updates, now } = input;
  const update = splitUpdateAt === null ? undefined : updates.find((u) => u.t === splitUpdateAt);
  if (split === 'mixed') {
    const parts = (
      [
        ['Measured', mix?.measured ?? 0],
        ['Projected', mix?.projected ?? 0],
        ['No split yet', mix?.none ?? 0],
        ['Split unavailable', mix?.unavailable ?? 0],
      ] as const
    ).filter(([, n]) => n > 0);
    return {
      badge: null,
      badgeTone: null,
      headline: parts.map(([label, n]) => `${label} ${n} min`).join(' · '),
      note: "Hover the 15m view for each minute's source.",
    };
  }
  const badge = BADGE_TEXT[split];
  const badgeTone = BADGE_TONE[split];
  switch (split) {
    case 'measured':
      return {
        badge,
        badgeTone,
        headline: splitUpdateAt === null ? '' : `Meta update at ${clockTime(splitUpdateAt)}`,
        note: update
          ? `Meta counted ${num(update.follower + update.nonFollower)} account views from ${clockTime(update.from)} to ${clockTime(update.t)}, ${pct(update.share)} non-follower. Shared across those minutes by each minute's views.`
          : '',
      };
    case 'projected':
      return {
        badge,
        badgeTone,
        headline: splitUpdateAt === null ? '' : `from the ${clockTime(splitUpdateAt)} update`,
        note: `Uses that update's ${pct(update?.share ?? null)} non-follower share. Replaced when Meta reports again, usually within 10–15 min.`,
      };
    case 'none':
      return { badge, badgeTone, headline: '', note: "Waiting for Meta's first account update since posting, usually within 10–15 min." };
    case 'unavailable': {
      const last = updates.reduce<number | null>((m, u) => (m === null || u.t > m ? u.t : m), null);
      return {
        badge,
        badgeTone,
        headline: '',
        note:
          last === null
            ? "Meta hasn't sent follower counts since this post went up."
            : `Meta hasn't sent follower counts for ${num(Math.max(0, (Math.min(now, postedAt + SPLIT_WINDOW_MIN * MIN_MS) - last) / MIN_MS))} min (last at ${clockTime(last)}). Shown as all views.`,
      };
    }
  }
}
