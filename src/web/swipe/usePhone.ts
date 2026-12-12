import { useSyncExternalStore } from 'react';
import { PHONE_QUERY } from './params';

let mq: MediaQueryList | null = null;
const query = () => (mq ??= window.matchMedia(PHONE_QUERY));

/** True on a phone: narrow and touch. Follows rotation and split view. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    (fn) => {
      const m = query();
      m.addEventListener('change', fn);
      return () => m.removeEventListener('change', fn);
    },
    () => query().matches,
    () => false,
  );
}

export function isPhone(): boolean {
  return typeof window !== 'undefined' && query().matches;
}
