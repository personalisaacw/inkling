export const NAV_TABS = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/posts', label: 'Posts', icon: 'posts' },
] as const satisfies readonly { to: '/' | '/posts'; label: 'Home' | 'Posts'; icon: 'home' | 'posts' }[];

export function activeTabIndex(pathname: string): number {
  // The goal calendar is a Home sub-screen, so Home stays selected.
  if (pathname === '/' || pathname === '/goal') return 0;
  if (pathname === '/posts' || pathname.startsWith('/posts/')) return 1;
  return -1;
}

export const SHRINK_AFTER_Y = 80;
export const EXPAND_ABOVE_Y = 40;
export const SCROLL_DELTA = 6;

export function nextShrunk(shrunk: boolean, y: number, dy: number): boolean {
  if (dy > SCROLL_DELTA && y > SHRINK_AFTER_Y) return true;
  if (dy < -SCROLL_DELTA || y < EXPAND_ABOVE_Y) return false;
  return shrunk;
}
