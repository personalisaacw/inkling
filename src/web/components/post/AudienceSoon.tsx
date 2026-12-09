const THRESHOLD = 100;

/** Placeholder for the Audience tab: Instagram only shares audience details from 100 followers. No API calls. */
export function AudienceSoon({ followers }: { followers: number | null }) {
  const reached = followers !== null && followers >= THRESHOLD;
  return (
    <section className="tile p-5 sm:p-6" aria-labelledby="aud-heading" data-testid="audience-soon">
      <div className="flex items-center gap-2">
        <span className="label">Audience</span>
        <span className="label rounded-pill bg-ink/10 px-2 py-0.5 text-ink-2 font-semibold">Coming soon</span>
      </div>
      <h2 id="aud-heading" className="mt-3 text-lg font-semibold">
        Where your viewers are from
      </h2>
      <p className="mt-1.5 mb-0 text-sm leading-relaxed text-ink-2">
        {reached
          ? "You've reached 100 followers. Audience details are coming soon."
          : 'Country, age and gender of the people watching. Instagram only shares this once an account has 100 followers.'}
      </p>
      {followers !== null && !reached ? (
        <>
          <div
            className="mt-4 h-2 rounded-pill bg-ink/10 overflow-hidden"
            role="img"
            aria-label={`${followers} of ${THRESHOLD} followers`}
          >
            <i className="block h-full rounded-pill bg-ink-2" style={{ width: `${Math.max(0, followers)}%` }} />
          </div>
          <p className="num mt-2 mb-0 text-sm text-ink-2">
            <b className="text-ink">{followers}</b> of {THRESHOLD} followers
          </p>
        </>
      ) : null}
    </section>
  );
}
