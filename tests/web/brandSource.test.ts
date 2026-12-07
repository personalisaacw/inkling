/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { brand } from "../../src/brand/brand";
import { brandCss, inputsHash, markPathsSource, previewHtml } from "../../scripts/brand/pure";
import assets from "../../src/brand/assets.generated.json";

describe("brand source", () => {
  it("markPaths.ts is generated from mark.js", () => {
    expect(readFileSync("src/web/components/brand/markPaths.ts", "utf8"), "run npm run brand").toBe(markPathsSource());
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
