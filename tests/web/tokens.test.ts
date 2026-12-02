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
  band: ["#1c191a", "#252123"],
  "band-line": ["#352f31", "#3b3638"],
  // Neutral hue retune (spec section 3.7)
  paper: ["#fbf7f9", "#121111"],
  surface: ["#ffffff", "#1b1819"],
  ink: ["#1c191a", "#f4edf0"],
  "ink-2": ["#585254", "#b6acb0"],
  "ink-3": ["#6c6266", "#91858a"],
  line: ["#e9e0e4", "#2c282a"],
};

// Old grey values from spec section 3.7; none may remain in styles.css.
const oldGreys = [
  "#faf8f5", "#1c1917", "#57534e", "#6b645d", "#e7e2da", "#121110", "#1a1917",
  "#f2efea", "#b4aea6", "#8f887f", "#2b2926", "#24221f", "#34302c", "#3a3733",
];

// Tokens identical in both modes, declared once in :root.
const same: Record<string, string> = {
  "band-ink": "#f4edf0",
  "band-ink-2": "#b6acb0",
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

  it("keeps light --surface white", () => {
    expect(light).toContain("--surface: #ffffff;");
  });

  it("has no old yellow-brown grey values left", () => {
    for (const v of oldGreys) expect(css.toLowerCase()).not.toContain(v);
  });

  it("maps the band tokens in @theme", () => {
    for (const n of ["band", "band-ink", "band-ink-2", "band-line", "band-good", "band-bad"]) {
      expect(css).toContain(`--color-${n}: var(--${n});`);
    }
  });
});
