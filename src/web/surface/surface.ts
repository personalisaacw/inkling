import { useCallback, useEffect, useSyncExternalStore } from 'react';

export type Surface = 'depth' | 'glass' | 'spotlight';
export const SURFACES: readonly Surface[] = ['depth', 'glass', 'spotlight'];
export const SURFACE_KEY = 'gd-surface';

const isSurface = (v: unknown): v is Surface => SURFACES.includes(v as Surface);

// The inline script in index.html duplicates these rules so data-surface is set before paint.
export function readSurface(storage: Pick<Storage, 'getItem'> | null): Surface {
  try {
    const v = storage?.getItem(SURFACE_KEY);
    return isSurface(v) ? v : 'depth';
  } catch {
    return 'depth';
  }
}

export function writeSurface(storage: Pick<Storage, 'setItem'> | null, s: Surface): void {
  try {
    storage?.setItem(SURFACE_KEY, s);
  } catch {
    // Private mode or a full store: the style just won't persist.
  }
}

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
let current: Surface | null = null;

function getSnapshot(): Surface {
  if (typeof document === 'undefined') return 'depth';
  current ??= readSurface(store());
  return current;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function apply(s: Surface) {
  if (typeof document !== 'undefined') document.documentElement.dataset.surface = s;
}

export function useSurface(): [Surface, (s: Surface) => void] {
  const surface = useSyncExternalStore(subscribe, getSnapshot, () => 'depth' as Surface);
  // Keep the attribute in step with the store (the inline script already set the first value).
  useEffect(() => apply(surface), [surface]);
  const set = useCallback((s: Surface) => {
    if (!isSurface(s)) return;
    current = s;
    apply(s);
    writeSurface(store(), s);
    listeners.forEach((l) => l());
  }, []);
  return [surface, set];
}
