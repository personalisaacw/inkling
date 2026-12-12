import { useRef, type ReactNode } from 'react';

/**
 * While `frozen`, the subtree keeps the element it last rendered with. React skips a subtree whose element is the
 * same object as last time, so nothing below re-renders because the parent did. (A Suspense freeze would hide the
 * page with display:none, which a neighbour page must never be.) State, context and store changes inside the
 * subtree are handled where they happen (see activity.ts).
 */
export function Frozen({ frozen, children }: { frozen: boolean; children: ReactNode }) {
  const last = useRef(children);
  if (!frozen || last.current == null) last.current = children;
  return <>{last.current}</>;
}
