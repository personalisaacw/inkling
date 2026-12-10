import { MARK_PATHS, type MarkTier } from './markPaths';

function tierFor(size: number): MarkTier {
  if (size >= 48) return 'full';
  if (size >= 24) return 'small';
  return 'fav';
}

/** The Inkling mark: an ink line dipping under a teal drop. Line is currentColor, the drop is the logo teal (--mark-drop). */
export function Mark({ size, title }: { size: number; title?: string }) {
  const p = MARK_PATHS[tierFor(size)];
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      <path
        d={p.line}
        fill="none"
        stroke="currentColor"
        strokeWidth={p.lineWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d={p.drop} fill="var(--mark-drop)" />
    </svg>
  );
}
