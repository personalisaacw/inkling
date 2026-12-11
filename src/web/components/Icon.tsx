import type { ReactNode } from 'react';

export type IconName =
  | 'views'
  | 'reach'
  | 'interactions'
  | 'followers'
  | 'clock'
  | 'health'
  | 'home'
  | 'posts'
  | 'style'
  | 'external'
  | 'growth';

// 16px grid, drawn inline, round caps and joins. Colour comes from currentColor.
const SHAPES: Record<IconName, ReactNode> = {
  views: (
    <>
      <path d="M1.5 8S3.8 3.5 8 3.5 14.5 8 14.5 8 12.2 12.5 8 12.5 1.5 8 1.5 8Z" />
      <circle cx="8" cy="8" r="2" />
    </>
  ),
  reach: (
    <>
      <circle cx="8" cy="8" r="1.5" />
      <path d="M4.9 4.9a4.4 4.4 0 0 0 0 6.2M11.1 4.9a4.4 4.4 0 0 1 0 6.2M2.8 2.8a7.4 7.4 0 0 0 0 10.4M13.2 2.8a7.4 7.4 0 0 1 0 10.4" />
    </>
  ),
  interactions: <path d="M8 13.5S2 10 2 6a3 3 0 0 1 6-.8A3 3 0 0 1 14 6c0 4-6 7.5-6 7.5Z" />,
  followers: (
    <>
      <circle cx="6" cy="5.5" r="2.5" />
      <path d="M1.5 13.5c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4M10.5 3.2a2.5 2.5 0 0 1 0 4.6M12.5 9.8c1.2.6 2 1.8 2 3.7" />
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5V8l2.2 1.5" />
    </>
  ),
  health: <path d="M1.5 8h3l1.8-4.5 3.4 9L11.5 8h3" />,
  home: <path d="M2 7.5 8 2.5l6 5M3.5 6.5V13.5h9V6.5" />,
  posts: <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />,
  style: (
    <>
      <path d="M2 4h7M12.5 4H14M2 12h1.5M7 12h7" />
      <circle cx="10.75" cy="4" r="1.75" />
      <circle cx="5.25" cy="12" r="1.75" />
      <path d="M2 8h12" />
    </>
  ),
  growth: <path d="M14.5 4.5 9 10 6 7 1.5 11.5M10.5 4.5h4v4" />,
  external: <path d="M6.5 3H3.5a1 1 0 0 0-1 1v8.5a1 1 0 0 0 1 1H12a1 1 0 0 0 1-1v-3M9.5 2.5h4v4M13.5 2.5 7.5 8.5" />,
};

/** 16px line icon. Decorative (aria-hidden) unless a label is given. */
export function Icon({ name, label, className }: { name: IconName; label?: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={16}
      height={16}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      className={className}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {SHAPES[name]}
    </svg>
  );
}
