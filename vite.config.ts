import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig, type Plugin } from "vite";
import { brand } from "./src/brand/brand";
import assets from "./src/brand/assets.generated.json";
import { brandManifest, brandPlugin } from "./scripts/brand/vite";

/**
 * Home's hero chart is a separate chunk (ViewsChart and the ECharts chunk it imports). Its import() only starts once the
 * entry has run, so tell the browser to fetch both alongside the entry. Found by module, never by hashed name.
 */
function preloadHeroChart(): Plugin {
  return {
    name: "preload-hero-chart",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const warn = (msg: string) => console.warn(`[preload-hero-chart] ${msg}`);
        const bundle = ctx.bundle;
        if (!bundle) return html;
        const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
        const root = chunks.find((c) => Object.keys(c.modules).some((m) => m.endsWith("components/charts/ViewsChart.tsx")));
        if (!root) {
          warn("components/charts/ViewsChart.tsx not found in the bundle: the hero chart chunks will not be preloaded.");
          return html;
        }
        const files = new Set<string>();
        const visit = (name: string) => {
          if (files.has(name)) return;
          files.add(name);
          const c = chunks.find((x) => x.fileName === name);
          c?.imports.forEach(visit);
        };
        visit(root.fileName);
        const links = [...files].filter((f) => !html.includes(`/${f}`)).map((f) => `<link rel="modulepreload" crossorigin href="/${f}">`).join("\n    ");
        return html.replace("</head>", `  ${links}\n  </head>`);
      },
    },
  };
}

/** Changes on every build, so saved data from a deploy with different response shapes is never restored. */
const BUILD_ID = `${Date.now()}`;

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  build: { outDir: "dist" },
  plugins: [
    react(),
    tailwindcss(),
    brandPlugin(),
    preloadHeroChart(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [assets.favicon, assets.appleTouchIcon, assets.faviconIco, assets.faviconIcoHashed, assets.favicon96, assets.rootAppleTouchIcon, assets.iconMaskable512].map((p) => p.slice(1)),
      manifest: brandManifest(brand, assets),
      workbox: {
        // App shell only. Never serve or cache the API or the demo/scheduled hooks.
        // No navigateFallback: a precached index.html would be served even after the Access session
        // expired, hiding the login redirect. Navigations go to the network first (3s), and the cached
        // shell is only the offline fallback.
        // html is not precached: workbox would answer "/" from the precache and skip the network.
        globPatterns: ["**/*.{js,css,svg,png,webmanifest}"],
        globIgnores: ["og/**"],
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) =>
              (request as unknown as { mode: string }).mode === "navigate" && !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/__scheduled") && url.pathname !== "/signin",
            handler: "NetworkFirst",
            options: { cacheName: "pages", networkTimeoutSeconds: 3 },
          },
        ],
      },
    }),
  ],
  server: {
    proxy: {
      "/api": "http://localhost:8787",
      "/signin": "http://localhost:8787",
      "/__scheduled": "http://localhost:8787",
    },
  },
});
