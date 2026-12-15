import { loadEnv, type HtmlTagDescriptor, type Plugin } from "vite";
import type { ManifestOptions } from "vite-plugin-pwa";
import { brand, type Brand } from "../../src/brand/brand";
import assetsJson from "../../src/brand/assets.generated.json";

export type Assets = typeof assetsJson;

const meta = (attrs: Record<string, string>): HtmlTagDescriptor => ({ tag: "meta", attrs });

export type SiteUrl = { ok: true; url: string | undefined } | { ok: false; message: string };

/** Empty or unset means "no site URL"; otherwise it must be an http(s) URL, and its trailing slash is dropped. */
export function normaliseSiteUrl(raw: string | undefined): SiteUrl {
  const v = raw?.trim();
  if (!v) return { ok: true, url: undefined };
  if (!/^https?:\/\//.test(v)) return { ok: false, message: `SITE_URL must start with http:// or https:// (got "${v}").` };
  if (/[<>\s]/.test(v) || v.indexOf("://") !== v.lastIndexOf("://")) {
    return { ok: false, message: `SITE_URL is not a plain address (got "${v}"). Use your real address, e.g. https://inkling.example.com.` };
  }
  return { ok: true, url: v.replace(/\/+$/, "") };
}

export function brandHeadTags(b: Brand, a: Assets, siteUrl?: string): HtmlTagDescriptor[] {
  const base = siteUrl?.replace(/\/+$/, "");
  const image = base ? base + a.preview : undefined;
  return [
    { tag: "title", children: b.name },
    meta({ name: "description", content: b.preview.description }),
    meta({ name: "theme-color", content: b.colours.paper.light, media: "(prefers-color-scheme: light)" }),
    meta({ name: "theme-color", content: b.colours.paper.dark, media: "(prefers-color-scheme: dark)" }),
    meta({ name: "apple-mobile-web-app-title", content: b.name }),
    { tag: "link", attrs: { rel: "icon", href: a.faviconIcoHashed, sizes: "48x48" } },
    { tag: "link", attrs: { rel: "icon", type: "image/png", sizes: "96x96", href: a.favicon96 } },
    { tag: "link", attrs: { rel: "icon", type: "image/svg+xml", href: a.favicon } },
    { tag: "link", attrs: { rel: "apple-touch-icon", href: a.appleTouchIcon } },
    meta({ property: "og:type", content: "website" }),
    meta({ property: "og:site_name", content: b.name }),
    meta({ property: "og:title", content: b.preview.title }),
    meta({ property: "og:description", content: b.preview.description }),
    ...(image
      ? [
          meta({ property: "og:image", content: image }),
          meta({ property: "og:image:width", content: "1200" }),
          meta({ property: "og:image:height", content: "630" }),
          meta({ property: "og:image:alt", content: b.preview.imageAlt }),
        ]
      : []),
    meta({ name: "twitter:card", content: image ? "summary_large_image" : "summary" }),
    meta({ name: "twitter:title", content: b.preview.title }),
    meta({ name: "twitter:description", content: b.preview.description }),
    ...(image ? [meta({ name: "twitter:image", content: image })] : []),
  ];
}

export function brandManifest(b: Brand, a: Assets): Partial<ManifestOptions> {
  return {
    name: b.name,
    short_name: b.shortName,
    description: b.tagline,
    display: "standalone",
    start_url: "/",
    scope: "/",
    background_color: b.colours.paper.light,
    theme_color: b.colours.paper.light,
    icons: [
      { src: a.icon192.slice(1), sizes: "192x192", type: "image/png" },
      { src: a.icon512.slice(1), sizes: "512x512", type: "image/png" },
      { src: a.iconMaskable512.slice(1), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

export function brandPlugin(): Plugin {
  let siteUrl: string | undefined;
  return {
    name: "brand-head",
    configResolved(config) {
      const raw = process.env.SITE_URL ?? loadEnv(config.mode, config.root, "").SITE_URL;
      const r = normaliseSiteUrl(raw);
      if (!r.ok) throw new Error(r.message);
      siteUrl = r.url;
      if (!siteUrl && config.command === "build") {
        console.warn("SITE_URL is not set: link previews will have no image. Put SITE_URL=https://… in .env.");
      }
    },
    transformIndexHtml: () => brandHeadTags(brand, assetsJson, siteUrl).map((t) => ({ ...t, injectTo: "head" as const })),
  };
}
