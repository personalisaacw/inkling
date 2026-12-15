/// <reference types="node" />
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { brand } from "../../src/brand/brand";
import assets from "../../src/brand/assets.generated.json";
import { brandHeadTags, brandManifest, normaliseSiteUrl } from "../../scripts/brand/vite";

const SITE = "https://example.test";
const tags = brandHeadTags(brand, assets, SITE);
const find = (tag: string, attrs: Record<string, string>) =>
  tags.find((t) => t.tag === tag && Object.entries(attrs).every(([k, v]) => t.attrs?.[k] === v));
const meta = (key: "name" | "property", v: string) => find("meta", { [key]: v })?.attrs?.content;
const IMAGE = SITE + assets.preview;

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

describe("brand head tags: site URL", () => {
  const pick = (ts: ReturnType<typeof brandHeadTags>, key: "name" | "property", v: string) =>
    ts.find((t) => t.tag === "meta" && t.attrs?.[key] === v)?.attrs?.content;

  it("a trailing slash on the site URL does not double up", () => {
    const ts = brandHeadTags(brand, assets, "https://example.test/");
    expect(pick(ts, "property", "og:image")).toBe("https://example.test" + assets.preview);
    expect(pick(ts, "name", "twitter:image")).toBe("https://example.test" + assets.preview);
  });

  it("without a site URL the image tags are left out and the card is a summary", () => {
    const ts = brandHeadTags(brand, assets, undefined);
    for (const p of ["og:image", "og:image:width", "og:image:height", "og:image:alt"]) expect(pick(ts, "property", p), p).toBeUndefined();
    expect(pick(ts, "name", "twitter:image")).toBeUndefined();
    expect(pick(ts, "name", "twitter:card")).toBe("summary");
    expect(ts.find((t) => t.tag === "title")?.children).toBe(brand.name);
    expect(pick(ts, "name", "description")).toBe(brand.preview.description);
    expect(ts.some((t) => t.tag === "link" && t.attrs?.rel === "apple-touch-icon")).toBe(true);
  });
});

describe("normaliseSiteUrl", () => {
  it("unset or empty gives no url", () => {
    expect(normaliseSiteUrl(undefined)).toEqual({ ok: true, url: undefined });
    expect(normaliseSiteUrl("")).toEqual({ ok: true, url: undefined });
  });
  it("strips a trailing slash", () => {
    expect(normaliseSiteUrl("https://example.test/")).toEqual({ ok: true, url: "https://example.test" });
  });
  it("rejects a value without http(s)://", () => {
    const r = normaliseSiteUrl("inkling.example");
    expect(r.ok).toBe(false);
  });
  it("rejects placeholders, whitespace and doubled schemes", () => {
    for (const bad of [
      "https://inkling.<your-subdomain>.workers.dev",
      "https://a>b.dev",
      "https://a b.dev",
      "https://a.devhttps://b.dev",
    ]) {
      expect(normaliseSiteUrl(bad).ok, bad).toBe(false);
    }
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
