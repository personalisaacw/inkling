import { describe, expect, it } from 'vitest';
import { CANCEL_PX, HOLD_MS, isPressTarget, pressState } from '../../src/web/surface/longPress';

describe('pressState', () => {
  it('is pending before the hold time', () => {
    expect(pressState(449, 0)).toBe('pending');
  });
  it('fires at the hold time when the pointer stayed put', () => {
    expect(pressState(450, 7)).toBe('fire');
  });
  it('cancels on movement of 8px or more', () => {
    expect(pressState(100, 8)).toBe('cancel');
    expect(pressState(600, 8)).toBe('cancel');
  });
  it('exposes the constants', () => {
    expect(HOLD_MS).toBe(450);
    expect(CANCEL_PX).toBe(8);
  });
});

describe('isPressTarget', () => {
  const stub = (matches: boolean) => {
    let seen = '';
    const el = {
      closest: (s: string) => {
        seen = s;
        return matches ? ({} as Element) : null;
      },
    } as unknown as Element;
    return { el, seen: () => seen };
  };
  it('is true when nothing interactive is an ancestor', () => {
    expect(isPressTarget(stub(false).el)).toBe(true);
  });
  it('is false inside an interactive element', () => {
    expect(isPressTarget(stub(true).el)).toBe(false);
  });
  it('checks the full selector list', () => {
    const s = stub(false);
    isPressTarget(s.el);
    const parts = s.seen().split(',').map((x) => x.trim());
    for (const part of [
      'a',
      'button',
      'input',
      'select',
      'textarea',
      'label',
      '[role=button]',
      '[role=group]',
      '[role=radio]',
      '[role=dialog]',
      '[contenteditable]',
      'canvas',
      'svg',
      'summary',
      '[tabindex]:not([tabindex="-1"])',
    ])
      expect(parts).toContain(part);
  });
});
