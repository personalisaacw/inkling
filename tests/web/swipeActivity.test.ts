import { renderToString } from 'react-dom/server';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { getActivity, isLive, setActivity, subscribeActivity, useIsLive } from '../../src/web/swipe/activity';

afterEach(() => setActivity({ activeTab: null, gesture: false }));

describe('isLive truth table', () => {
  const tabs = [0, 1, 2] as const;
  it('no gesture: every tab is live', () => {
    for (const activeTab of [null, 0, 1, 2] as const) for (const t of tabs) expect(isLive({ activeTab, gesture: false }, t)).toBe(true);
  });
  it('gesture: only the active tab is live', () => {
    for (const a of tabs) for (const t of tabs) expect(isLive({ activeTab: a, gesture: true }, t)).toBe(a === t);
  });
  it('gesture with no active tab: nothing is live', () => {
    for (const t of tabs) expect(isLive({ activeTab: null, gesture: true }, t)).toBe(false);
  });
});

describe('activity store', () => {
  it('starts idle, patches, and notifies subscribers once per change', () => {
    expect(getActivity()).toEqual({ activeTab: null, gesture: false });
    let n = 0;
    const off = subscribeActivity(() => n++);
    setActivity({ activeTab: 1 });
    setActivity({ activeTab: 1 }); // no change: no notification
    setActivity({ gesture: true });
    expect(getActivity()).toEqual({ activeTab: 1, gesture: true });
    expect(n).toBe(2);
    off();
    setActivity({ gesture: false });
    expect(n).toBe(2);
  });

  it('useIsLive reads the store', () => {
    function Probe({ tab }: { tab: 0 | 1 | 2 }) {
      return createElement('i', null, String(useIsLive(tab)));
    }
    setActivity({ activeTab: 2, gesture: true });
    expect(renderToString(createElement(Probe, { tab: 2 }))).toContain('true');
    expect(renderToString(createElement(Probe, { tab: 0 }))).toContain('false');
    setActivity({ gesture: false });
    expect(renderToString(createElement(Probe, { tab: 0 }))).toContain('true');
  });
});
