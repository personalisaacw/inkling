/// <reference types="node" />
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { brand } from "../../src/brand/brand";
import assets from "../../src/brand/assets.generated.json";
import { brandHeadTags, brandManifest } from "../../scripts/brand/vite";

const tags = brandHeadTags(brand, assets);
const find = (tag: string, attrs: Record<string, string>) =>
  tags.find((t) => t.tag === tag && Object.entries(attrs).every(([k, v]) => t.attrs?.[k] === v));
const meta = (key: "name" | "property", v: string) => find("meta", { [key]: v })?.attrs?.content;
const IMAGE = brand.siteUrl + assets.preview;

describe("brand head tags", () => {
  it("title, description and app title", () => {
    expect(tags.find((t) => t.tag === "title")?.children).toBe(brand.name);
    expect(meta("name", "description")).toBe(brand.preview.description);
    expect(meta("name", "apple-mobile-web-app-title")).toBe(brand.shortName);
  });

  it("theme colours keep their media attributes", () => {
    expect(find("meta", { name: "theme-color", media: "(prefers-color-scheme: light)" })?.attrs?.content).toBe(brand.colours.paper.light);
    expect(find("meta", { name: "theme-color", media: "(prefers-color-scheme: dark)" })?.attrs?.content).toBe(brand.colours.paper.dark);
  });

  it("icon links point at the hashed assets", () => {
    expect(find("link", { rel: "icon", type: "image/svg+xml" })?.attrs?.href).toBe(assets.favicon);
    expect(find("link", { rel: "apple-touch-icon" })?.attrs?.href).toBe(assets.appleTouchIcon);
    expect(find("link", { rel: "icon", sizes: "48x48" })?.attrs?.href).toBe(assets.faviconIcoHashed);
    expect(find("link", { rel: "icon", type: "image/png", sizes: "96x96" })?.attrs?.href).toBe(assets.favicon96);
  });

  it("icon links are ordered ICO, PNG, SVG, apple-touch", () => {
    const at = (href: string) => tags.findIndex((t) => t.tag === "link" && t.attrs?.href === href);
    const [ico, png, svg, touch] = [assets.faviconIcoHashed, assets.favicon96, assets.favicon, assets.appleTouchIcon].map(at);
    expect(ico).toBeGreaterThanOrEqual(0);
    expect(ico).toBeLessThan(png);
    expect(png).toBeLessThan(svg);
    expect(svg).toBeLessThan(touch);
  });

  it("open graph and twitter preview tags", () => {
    expect(meta("property", "og:type")).toBe("website");
    expect(meta("property", "og:site_name")).toBe(brand.name);
    expect(meta("property", "og:title")).toBe(brand.preview.title);
    expect(meta("property", "og:description")).toBe(brand.preview.description);
    expect(meta("property", "og:image")).toBe(IMAGE);
    expect(meta("property", "og:image:width")).toBe("1200");
    expect(meta("property", "og:image:height")).toBe("630");
    expect(meta("property", "og:image:alt")).toBe(brand.preview.imageAlt);
    expect(meta("name", "twitter:card")).toBe("summary_large_image");
    expect(meta("name", "twitter:title")).toBe(brand.preview.title);
    expect(meta("name", "twitter:description")).toBe(brand.preview.description);
    expect(meta("name", "twitter:image")).toBe(IMAGE);
  });
});

describe("brand manifest", () => {
  const m = brandManifest(brand, assets);
  it("values", () => {
    expect(m).toMatchObject({
      name: brand.name,
      short_name: brand.shortName,
      description: brand.tagline,
      display: "standalone",
      start_url: "/",
      scope: "/",
      background_color: brand.colours.paper.light,
      theme_color: brand.colours.paper.light,
    });
    expect(m.icons).toEqual([
      { src: assets.icon192.slice(1), sizes: "192x192", type: "image/png" },
      { src: assets.icon512.slice(1), sizes: "512x512", type: "image/png" },
      { src: assets.iconMaskable512.slice(1), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ]);
  });
  it("every icon exists under public/", () => {
    for (const i of m.icons ?? []) expect(existsSync(`public/${i.src}`), i.src).toBe(true);
  });
});
