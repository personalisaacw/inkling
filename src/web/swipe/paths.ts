import type { Mode } from './arbiter';
import type { Tab } from './scrollMemory';

export const TAB_PATHS = ['/', '/posts', '/growth'] as const;

/** Paths the phone shell renders (the three tabs and a post). Everything else keeps the plain outlet. */
export function isShellPath(pathname: string): boolean {
  return (TAB_PATHS as readonly string[]).includes(pathname) || /^\/posts\/[^/]+$/.test(pathname);
}

export function modeOf(pathname: string): Mode {
  return pathname.startsWith('/posts/') ? 'post' : 'tabs';
}

/** The tab a shell path belongs to: a post belongs to Posts. */
export function tabOf(pathname: string): Tab {
  const i = (TAB_PATHS as readonly string[]).indexOf(pathname);
  return (i < 0 ? 1 : i) as Tab;
}

export function isTabPath(pathname: string | undefined): boolean {
  return pathname !== undefined && (TAB_PATHS as readonly string[]).includes(pathname);
}
