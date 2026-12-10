// The single source of brand values. Edit here, then run `npm run brand`.
export const brand = {
  name: "Inkling",
  shortName: "Inkling",
  tagline: "Know in the first hour whether a post is taking off.",
  preview: {
    title: "Inkling",
    description: "Know in the first hour whether a post is taking off. Sign in to see your posts.",
    imageAlt: "Inkling: know in the first hour whether a post is taking off",
    cta: "Sign in to see your posts",
  },
  siteUrl: "https://ig-dashboard.isaacw.workers.dev",
  colours: {
    paper: { light: "#F5F7FA", dark: "#0B101B" },
    ink: { light: "#131A2A", dark: "#EEF2F8" },
    markDrop: "#2DD4BF",
    muted: { light: "#4A5468", dark: "#AAB4C5" },
  },
} as const;

export type Brand = typeof brand;

/** The logo geometry source, relative to the repo root. */
export const MARK_SOURCE = "docs/brand/mark/inkling.js";
