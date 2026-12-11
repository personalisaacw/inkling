/** The right-pointing disclosure chevron shared by list rows, the Home Followers tile and the table toggle. */
export function Chevron({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 text-ink-3 ${className}`.trim()}>
      <path d="M6 3.5 10.5 8 6 12.5" />
    </svg>
  );
}
