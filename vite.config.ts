import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vite";
import { brand } from "./src/brand/brand";
import assets from "./src/brand/assets.generated.json";
import { brandManifest, brandPlugin } from "./scripts/brand/vite";

export default defineConfig({
  build: { outDir: "dist" },
  plugins: [
    react(),
    tailwindcss(),
    brandPlugin(),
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
