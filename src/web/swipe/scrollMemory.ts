// Each tab remembers the window scroll position it was left at (taps and swipes alike). The remembered value is
// clamped when it is used, so a list that got shorter never leaves blank space under it.
export type Tab = 0 | 1 | 2;

const saved: number[] = [0, 0, 0];

const known = (tab: number): tab is Tab => tab === 0 || tab === 1 || tab === 2;

/** Remembers `y` for the tab. Negative and non-finite values are ignored. */
export function save(tab: Tab, y: number): void {
  if (!known(tab) || !Number.isFinite(y)) return;
  saved[tab] = Math.max(0, y);
}

/** The scroll offset to show the tab at: what it remembers, never past the bottom of a page `pageHeight` tall. */
export function offsetFor(tab: Tab, pageHeight: number, viewport: number): number {
  if (!known(tab)) return 0;
  return Math.min(saved[tab], Math.max(0, pageHeight - viewport));
}

/** Tests only. */
export function resetScrollMemory(): void {
  saved[0] = saved[1] = saved[2] = 0;
}
