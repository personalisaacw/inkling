import { SWIPE } from './params';

export type Mode = 'tabs' | 'post';
export type StartKind = 'pill' | 'control' | 'content';
export type Owner =
  | { kind: 'none' }
  | { kind: 'pager'; edge: 'left' | 'right' | null }
  | { kind: 'back'; edge: boolean };
export type Lock = 'pending' | 'horizontal' | 'vertical';

const NONE: Owner = { kind: 'none' };

/** Decides once per touch who owns it, from where it starts. */
export function startOwner(args: {
  x: number;
  width: number;
  mode: Mode;
  start: StartKind;
  standalone: boolean;
  fullBack: boolean;
}): Owner {
  const { x, width, mode, start, standalone, fullBack } = args;
  if (start === 'pill') return NONE;

  // Edge zones are ours only in the home-screen app; Safari keeps its own.
  if (standalone) {
    const left = x < SWIPE.edge;
    const right = x > width - SWIPE.edge;
    if (mode === 'tabs') {
      if (left) return { kind: 'pager', edge: 'left' };
      if (right) return { kind: 'pager', edge: 'right' };
    } else if (left) {
      return { kind: 'back', edge: true };
    }
  }

  if (start === 'control') return NONE;
  if (mode === 'tabs') return { kind: 'pager', edge: null };
  return fullBack ? { kind: 'back', edge: false } : NONE;
}

/** Stateless; the caller stores the first non-pending result. */
export function decideLock(args: { dx: number; dy: number; owner: Owner; mode: Mode }): Lock {
  const { dx, dy, owner, mode } = args;
  if (Math.hypot(dx, dy) < SWIPE.slop) return 'pending';
  if (owner.kind === 'none') return 'vertical';
  if (owner.kind === 'back' && dx <= 0) return 'vertical';
  const edge = owner.kind === 'pager' ? owner.edge : owner.kind === 'back' && owner.edge ? 'left' : null;
  if (edge) {
    // Edge owners lock only toward their allowed direction and within 45 degrees,
    // so a vertical scroll that starts in the strip still scrolls.
    const allowed = edge === 'left' ? dx > 0 : dx < 0;
    return allowed && Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical';
  }
  if (mode === 'post' && dx < 0) return 'vertical';
  return Math.abs(dx) >= SWIPE.lockRatio * Math.abs(dy) ? 'horizontal' : 'vertical';
}
