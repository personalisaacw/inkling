import { useEffect, useState, type ReactNode } from 'react';

/**
 * Mounts its children one frame after the screen that holds it, instead of in the same task. Used for blocks that
 * are still invisible during the screen's first frames (their staggered entrance has not reached them yet), so a long
 * screen does not freeze the frame it appears in.
 */
export function Later({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return on ? <>{children}</> : null;
}
