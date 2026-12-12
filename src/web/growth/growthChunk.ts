// Growth's code (and the charting library with it) is a lazy chunk. This is the one place that loads it, so the
// router, the phone shell and the warm-up all share the same import and know when it has arrived.
import type { ComponentType } from 'react';

type Module = typeof import('./GrowthPage');
let loaded: Module | null = null;
let pending: Promise<Module> | null = null;

export function loadGrowthPage(): Promise<Module> {
  return (pending ??= import('./GrowthPage').then(
    (m) => (loaded = m),
    (e) => {
      pending = null; // a failed load can be asked for again
      throw e;
    },
  ));
}

export const growthChunkLoaded = (): boolean => loaded !== null;
export const loadedGrowthPage = (): ComponentType | null => loaded?.GrowthPage ?? null;
