import { MARK_PATHS, type MarkTier } from './markPaths';

function tierFor(size: number): MarkTier {
  if (size >= 48) return 'full';
  if (size >= 24) return 'small';
  return 'fav';
}

/** The Inkling mark: a data line swelling into a drop, with a dashed "now" line. Line is currentColor, the drop is the logo teal (--mark-drop). */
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
      {p.furniture ? (
        <path d={p.furniture} fill="none" stroke="currentColor" strokeWidth={p.furnitureWidth} strokeLinecap="round" />
      ) : null}
      <path
        d={p.line}
        fill="none"
        stroke="currentColor"
        strokeWidth={p.lineWidth}
        strokeLinecap="round"
        strokeLinejoin="miter"
        strokeMiterlimit={10}
      />
      <path d={p.drop} fill="var(--mark-drop)" />
    </svg>
  );
}
