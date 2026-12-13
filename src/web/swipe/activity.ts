// Which tab page is on screen and whether a gesture (swipe or pill slide) is running. A tiny external store: pages
// read it imperatively (an inactive page must not re-render when a gesture starts), React hooks subscribe only
// where a render is wanted.
import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useSyncExternalStore } from 'react';
import type { QueryObserverResult } from '@tanstack/react-query';
import { queryClient } from '../queryClient';
import { backgroundQueue } from './queue';
import type { Tab } from './scrollMemory';

export interface Activity {
  activeTab: Tab | null;
  gesture: boolean;
}

let state: Activity = { activeTab: null, gesture: false };
const listeners = new Set<() => void>();

export function getActivity(): Activity {
  return state;
}

export function setActivity(patch: Partial<Activity>): void {
  const next = { ...state, ...patch };
  if (next.activeTab === state.activeTab && next.gesture === state.gesture) return;
  state = next;
  for (const l of [...listeners]) l();
}

export function subscribeActivity(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** A tab is live when it is the active one, or when no gesture is running. */
export function isLive(a: Activity, tab: Tab): boolean {
  return a.activeTab === tab || !a.gesture;
}

/** Subscribes the caller to the store; use only where a render on change is wanted. */
export function useIsLive(tab: Tab): boolean {
  const snap = () => isLive(state, tab);
  return useSyncExternalStore(subscribeActivity, snap, snap);
}

/** Which tab page the component is rendered in; null outside the phone shell (desktop, post layer). */
export const TabContext = createContext<Tab | null>(null);

/**
 * The result fields the pages read. Listing them keeps React Query's "render only for what you read" (an option
 * function turns tracking off). `isFetching` matters only while the error panel is up (its retry state).
 */
type Field = keyof QueryObserverResult;

export function liveFields(queryKey: readonly unknown[]): Field[] {
  const fields: Field[] = ['data', 'error', 'isError', 'isPlaceholderData', 'status'];
  if (queryClient.getQueryState(queryKey)?.status === 'error') fields.push('isFetching');
  return fields;
}

/**
 * `notifyOnChangeProps` for the page queries. A page that is not on screen never renders for a data change when it
 * happens: the change is held and the page catches up through the background queue (which does not run during a
 * gesture or for 300 ms after it), so there is no commit mid-swipe and no render competing with a frame. A page
 * that becomes the active one with a change still held renders it at once. Outside the shell (desktop, the post
 * layer) the option is left unset: setting it would turn off React Query's "render only for what you read".
 */
export function useLiveGate(queryKey: readonly unknown[]): (() => Field[] | undefined) | undefined {
  const tab = useContext(TabContext);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const missed = useRef(false);
  const queued = useRef(false);
  const key = JSON.stringify(queryKey);
  useEffect(() => {
    if (tab === null) return;
    return subscribeActivity(() => {
      if (!missed.current || state.activeTab !== tab || state.gesture) return;
      missed.current = false;
      bump();
    });
  }, [tab]);
  const gate = useCallback(() => {
    if (tab === null) return undefined;
    if (state.activeTab === tab) return liveFields(queryKey);
    missed.current = true;
    if (!queued.current) {
      queued.current = true;
      backgroundQueue.add(() => {
        queued.current = false;
        if (!missed.current) return;
        missed.current = false;
        bump();
      }, 'low');
    }
    return [];
  }, [tab, key]);
  return tab === null ? undefined : gate;
}

/**
 * For clocks: true when a tick should render now. An inactive page's tick is handed to the background queue, which
 * does not run during a gesture and for 300 ms after it, so the page is already current when it is next shown.
 */
export function useTickGate(): (apply: () => void) => void {
  const tab = useContext(TabContext);
  const pending = useRef(false);
  return useCallback(
    (apply: () => void) => {
      if (tab === null || state.activeTab === tab) return apply();
      if (pending.current) return;
      pending.current = true;
      backgroundQueue.add(() => {
        pending.current = false;
        apply();
      }, 'low');
    },
    [tab],
  );
}

/** A page polls while it is on screen or next to the one that is (spec 6.7). On a post nothing is active: only Posts, underneath it, polls. */
export function pollsOn(a: Activity, tab: Tab): boolean {
  return a.activeTab === null ? tab === 1 : Math.abs(a.activeTab - tab) <= 1;
}

/** Makes every observer of the query re-read its refetchInterval (the option is only evaluated after a fetch or an options update). */
export function nudgePolling(queryKey: readonly unknown[]): void {
  const q = queryClient.getQueryCache().find({ queryKey, exact: true });
  for (const o of q?.observers ?? []) o.setOptions(o.options);
}

/**
 * `refetchInterval` for the page queries: the interval while the page is on screen or adjacent, false otherwise. When a
 * tab change moves the page across that line, the observers are told after the background queue's quiet period, so the
 * change costs no render and nothing inside a gesture. Outside the shell the interval is always on.
 */
export function usePollGate(queryKey: readonly unknown[], interval: number): number | false | (() => number | false) {
  const tab = useContext(TabContext);
  const key = JSON.stringify(queryKey);
  useEffect(() => {
    if (tab === null) return;
    let was = pollsOn(state, tab);
    return subscribeActivity(() => {
      const now = pollsOn(state, tab);
      if (now === was) return;
      was = now;
      backgroundQueue.add(() => nudgePolling(queryKey), 'low');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, key]);
  return useCallback(() => (tab === null || pollsOn(state, tab) ? interval : false), [tab, interval]);
}
