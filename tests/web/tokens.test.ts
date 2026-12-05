/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/web/styles.css", "utf8");

const marker = "@media (prefers-color-scheme: dark)";
const split = css.indexOf(marker);
const light = css.slice(0, split);
const dark = css.slice(split);

// Tokens whose light and dark values differ (spec section 5.2). Compared case-insensitively.
const differing: Record<string, [string, string]> = {
  paper: ["#F5F7FA", "#0B101B"],
  surface: ["#FFFFFF", "#141B29"],
  ink: ["#131A2A", "#EEF2F8"],
  "ink-2": ["#4A5468", "#AAB4C5"],
  "ink-3": ["#636D82", "#8390A5"],
  line: ["#E2E7EE", "#253046"],
  signal: ["#0A8478", "#2DD4BF"],
  "signal-soft": ["#DDF3F0", "#0E2F2E"],
  "signal-text": ["#08675E", "#5EEAD4"],
  "series-follower": ["#828DA2", "#6E7B94"],
  warn: ["#B45309", "#FBBF24"],
  bad: ["#B91C1C", "#F87171"],
};

// Tokens identical in both modes, declared once in :root.
const same: Record<string, string> = {
  "series-nonfollower": "var(--signal)",
  good: "var(--ink-2)",
  action: "var(--ink)",
  "action-ink": "var(--paper)",
};

const lc = (s: string) => s.toLowerCase();

describe("colour tokens", () => {
  it("has a dark media block", () => {
    expect(split).toBeGreaterThan(0);
  });

  for (const [name, [l, d]] of Object.entries(differing)) {
    it(`--${name} has light and dark values`, () => {
      expect(lc(light)).toContain(lc(`--${name}: ${l};`));
      expect(lc(dark)).toContain(lc(`--${name}: ${d};`));
    });
  }

  for (const [name, v] of Object.entries(same)) {
    it(`--${name} is declared once in :root`, () => {
      expect(light).toContain(`--${name}: ${v};`);
      expect(dark).not.toContain(`--${name}:`);
    });
  }

  it("contains none of the removed magenta and band tokens", () => {
    // live-pulse is asserted absent in Task 5, when .live-dot is replaced.
    for (const s of ["--accent", "--band", "#c13584", "#f06ba8"]) {
      expect(lc(css)).not.toContain(s);
    }
  });

  it("maps every token in @theme", () => {
    const names = [...Object.keys(differing), ...Object.keys(same)];
    for (const n of names) expect(css).toContain(`--color-${n}: var(--${n});`);
  });

  it("defines the radii", () => {
    expect(css).toContain("--radius-tile: 16px;");
    expect(css).toContain("--radius-control: 10px;");
    expect(css).toContain("--radius-pill: 999px;");
    expect(css).not.toContain("--radius-panel");
  });

  it("defines the metric and tile classes", () => {
    expect(css).toContain(".metric {");
    expect(css).toContain("letter-spacing: -0.045em");
    expect(css).toContain(".metric-unit {");
    expect(css).toContain(".tile {");
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.tsx?$/.test(p) ? [p] : [];
  });
}

describe("no colour literals in src/web", () => {
  const literal = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\brgba?\(|\bhsla?\(/i;
  for (const file of walk("src/web")) {
    it(file, () => {
      expect(readFileSync(file, "utf8")).not.toMatch(literal);
    });
  }
});
