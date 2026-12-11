export const NAV_TABS = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/posts', label: 'Posts', icon: 'posts' },
  { to: '/growth', label: 'Growth', icon: 'growth' },
] as const satisfies readonly {
  to: '/' | '/posts' | '/growth';
  label: 'Home' | 'Posts' | 'Growth';
  icon: 'home' | 'posts' | 'growth';
}[];

export function activeTabIndex(pathname: string): number {
  // The goal calendar is a Home sub-screen, so Home stays selected.
  if (pathname === '/' || pathname === '/goal') return 0;
  if (pathname === '/posts' || pathname.startsWith('/posts/')) return 1;
  if (pathname === '/growth' || pathname.startsWith('/growth/')) return 2;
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
