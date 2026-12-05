/** Signal dot with an expanding ring. Purely decorative; the text next to it carries the meaning. */
export function LiveRing({ className }: { className?: string }) {
  return <span className={className ? `live-ring ${className}` : 'live-ring'} aria-hidden="true" />;
}
