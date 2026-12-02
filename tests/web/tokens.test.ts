/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/web/styles.css", "utf8");

const marker = "@media (prefers-color-scheme: dark)";
const split = css.indexOf(marker);
const light = css.slice(0, split);
const dark = css.slice(split);

// Tokens whose light and dark values differ (spec section 3.6).
const differing: Record<string, [string, string]> = {
  accent: ["#c13584", "#f06ba8"],
  "accent-soft": ["#fbeaf3", "#2a1420"],
  "series-nonfollower": ["#c13584", "#f06ba8"],
  "series-follower": ["#d98abb", "#8e4a6e"],
  band: ["#1c1917", "#24221f"],
  "band-line": ["#34302c", "#3a3733"],
};

// Tokens identical in both modes, declared once in :root.
const same: Record<string, string> = {
  "band-ink": "#f2efea",
  "band-ink-2": "#b4aea6",
  "band-good": "#4ade80",
  "band-bad": "#f87171",
};

describe("colour tokens", () => {
  it("has a dark media block", () => {
    expect(split).toBeGreaterThan(0);
  });

  for (const [name, [l, d]] of Object.entries(differing)) {
    it(`--${name} has light and dark values`, () => {
      expect(light).toContain(`--${name}: ${l};`);
      expect(dark).toContain(`--${name}: ${d};`);
    });
  }

  for (const [name, v] of Object.entries(same)) {
    it(`--${name} is declared once in :root`, () => {
      expect(light).toContain(`--${name}: ${v};`);
      expect(dark).not.toContain(`--${name}:`);
    });
  }

  it("maps the band tokens in @theme", () => {
    for (const n of ["band", "band-ink", "band-ink-2", "band-line", "band-good", "band-bad"]) {
      expect(css).toContain(`--color-${n}: var(--${n});`);
    }
  });
});
