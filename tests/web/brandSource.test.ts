/// <reference types="node" />
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { brand, MARK_SOURCE } from "../../src/brand/brand";
import { brandCss, inputsHash, markPathsSource, previewHtml } from "../../scripts/brand/pure";
import assets from "../../src/brand/assets.generated.json";

describe("brand source", () => {
  it("markPaths.ts is generated from inkling.js", () => {
    expect(readFileSync("src/web/components/brand/markPaths.ts", "utf8"), "run npm run brand").toBe(markPathsSource());
  });

  it("MARK_SOURCE is the L5 source", () => {
    expect(MARK_SOURCE).toBe("src/brand/mark/inkling.js");
    expect(existsSync("docs/brand/mark/inkling.js")).toBe(false);
  });

  it("brand CSS is generated from brand.ts", () => {
    expect(readFileSync("src/web/brand.generated.css", "utf8"), "run npm run brand").toBe(brandCss(brand));
  });

  it("preview card uses the brand CTA", () => {
    expect(previewHtml(brand)).toContain(`${brand.preview.cta} →`);
  });

  it("assets are not stale", () => {
    expect(assets.inputsHash, "brand assets are stale: run npm run brand").toBe(inputsHash());
  });

  it("brand CSS values", () => {
    const css = brandCss(brand);
    const i = css.indexOf("prefers-color-scheme: dark");
    expect(i).toBeGreaterThan(0);
    const light = css.slice(0, i);
    const dark = css.slice(i);
    expect(light).toContain(`--paper: ${brand.colours.paper.light};`);
    expect(light).toContain(`--ink: ${brand.colours.ink.light};`);
    expect(light).toContain(`--mark-drop: ${brand.colours.markDrop};`);
    expect(dark).toContain(`--paper: ${brand.colours.paper.dark};`);
    expect(dark).toContain(`--ink: ${brand.colours.ink.dark};`);
    expect(dark).not.toContain("--mark-drop");
  });

  it("styles.css imports brand CSS and no longer declares brand tokens", () => {
    const css = readFileSync("src/web/styles.css", "utf8");
    expect(css).toContain('@import "./brand.generated.css";');
    expect(css).not.toMatch(/--paper:\s*#/);
    expect(css).not.toMatch(/--ink:\s*#/);
    expect(css).not.toMatch(/--mark-drop:/);
  });
});
