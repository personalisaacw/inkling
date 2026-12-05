import { BREAKOUT_MULTIPLIER } from '../../../shared/metrics';
import type { Traction } from '../../../shared/types';
import { formatPercent } from '../../format';
import { Tooltip } from '../Tooltip';

const dec = (n: number, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: d });

interface RowProps {
  label: string;
  value: string | null;
  unit?: string;
  /** Explains a missing value (shown as the tooltip on the dash). */
  whyMissing: string;
  help: string;
}

function Row({ label, value, unit, whyMissing, help }: RowProps) {
  return (
    <div className="py-3 border-t border-line first:border-t-0 first:pt-0">
      <dt className="label">{label}</dt>
      <dd className="m-0 mt-1 flex items-baseline gap-2">
        {value === null ? (
          <Tooltip content={whyMissing}>
            <span className="num text-xl font-semibold text-ink-3">
              —<span className="sr-only"> {whyMissing}</span>
            </span>
          </Tooltip>
        ) : (
          <span className="num text-xl font-semibold">{value}</span>
        )}
        {value !== null && unit ? <span className="text-sm text-ink-2">{unit}</span> : null}
      </dd>
      <p className="m-0 mt-0.5 text-sm text-ink-2">{value === null ? whyMissing : help}</p>
    </div>
  );
}

export function TractionPanel({ traction: t }: { traction: Traction }) {
  const early = t.sharesSavesPer100Early;
  const late = t.sharesSavesPer100Late;
  const trend = early !== null && late !== null ? `${dec(early)} early, ${dec(late)} late` : null;
  return (
    <section className="bg-surface border border-line rounded-tile p-4 sm:p-5 min-w-0">
      <h2 className="text-base font-semibold">Traction</h2>
      <p className="text-sm text-ink-2 mt-0.5 mb-4">How the first hour is going</p>
      <dl className="m-0">
        <Row
          label="Velocity"
          value={t.velocityPerMin === null ? null : dec(t.velocityPerMin, t.velocityPerMin >= 10 ? 0 : 1)}
          unit="views / min"
          whyMissing="Needs at least one captured minute."
          help="Average over minutes we captured."
        />
        <Row
          label="Breakout minute"
          value={t.breakoutMinute === null ? null : `Minute ${t.breakoutMinute}`}
          whyMissing={`No breakout yet: needs a minute with 10+ views and at least ${BREAKOUT_MULTIPLIER}× the recent average.`}
          help={`First minute views jumped to at least ${BREAKOUT_MULTIPLIER}× the recent average.`}
        />
        <Row
          label="Non-follower share"
          value={t.nonFollowerShare === null ? null : formatPercent(t.nonFollowerShare)}
          whyMissing="Needs minutes with an estimated follower split."
          help="Share of first-hour views from people who don't follow you (estimated)."
        />
        <Row
          label="Shares + saves per 100 views"
          value={trend}
          whyMissing="Needs views in both the first 15 minutes and the rest of the hour."
          help="First 15 minutes vs the remaining 45."
        />
        <Row
          label="Reach / views"
          value={t.reachViewRatio === null ? null : dec(t.reachViewRatio, 2)}
          whyMissing="Needs views and reach from a capture."
          help="Near 1 means mostly unique people; lower means repeat views."
        />
        <Row
          label="Follows per 1k non-follower views"
          value={t.followsPer1kNonFollower === null ? null : dec(t.followsPer1kNonFollower, 1)}
          whyMissing="Needs an estimated non-follower split and a follows count."
          help="How well strangers turn into followers."
        />
      </dl>
    </section>
  );
}

function StripItem({ label, value, unit, whyMissing }: { label: string; value: string | null; unit?: string; whyMissing: string }) {
  return (
    <div className="min-w-0">
      <dt className="label">{label}</dt>
      <dd className="m-0 mt-1">
        {value === null ? (
          <Tooltip content={whyMissing}>
            <span className="num text-lg font-semibold text-ink-3">
              —<span className="sr-only"> {whyMissing}</span>
            </span>
          </Tooltip>
        ) : (
          <span className="num text-lg font-semibold">{value}</span>
        )}
        {value !== null && unit ? <span className="block text-sm text-ink-2">{unit}</span> : null}
      </dd>
    </div>
  );
}

/** Compact 3-metric verdict shown above the hour-1 chart below 1024px; the full panel follows the chart. */
export function TractionStrip({ traction: t }: { traction: Traction }) {
  return (
    <section aria-label="Traction summary" className="lg:hidden mt-4 py-4 border-b border-line">
      <dl className="m-0 grid grid-cols-3 gap-x-4">
        <StripItem
          label="Velocity"
          value={t.velocityPerMin === null ? null : dec(t.velocityPerMin, t.velocityPerMin >= 10 ? 0 : 1)}
          unit="views / min"
          whyMissing="Needs at least one captured minute."
        />
        <StripItem
          label="Breakout"
          value={t.breakoutMinute === null ? null : `Min ${t.breakoutMinute}`}
          whyMissing="No breakout yet."
        />
        <StripItem
          label="Non-follower"
          value={t.nonFollowerShare === null ? null : formatPercent(t.nonFollowerShare)}
          unit="estimated share"
          whyMissing="Needs minutes with an estimated follower split."
        />
      </dl>
    </section>
  );
}
