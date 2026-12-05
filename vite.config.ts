import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vite";

export default defineConfig({
  build: { outDir: "dist" },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/apple-touch-icon.png", "icons/favicon.svg", "icons/icon-maskable-512.png"],
      manifest: {
        name: "Inkling",
        short_name: "Inkling",
        description: "Know in the first hour whether a post is taking off.",
        display: "standalone",
        start_url: "/",
        scope: "/",
        background_color: "#F5F7FA",
        theme_color: "#F5F7FA",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // App shell only. Never serve or cache the API or the demo/scheduled hooks.
        // No navigateFallback: a precached index.html would be served even after the Access session
        // expired, hiding the login redirect. Navigations go to the network first (3s), and the cached
        // shell is only the offline fallback.
        // html is not precached: workbox would answer "/" from the precache and skip the network.
        globPatterns: ["**/*.{js,css,svg,png,webmanifest}"],
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) =>
              (request as unknown as { mode: string }).mode === "navigate" && !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/__scheduled"),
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
      "/__scheduled": "http://localhost:8787",
    },
  },
});
