import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // src/update.ts registers it, and a new version waits until nothing is lost by it
      registerType: "prompt",
      injectRegister: false,
      manifest: {
        name: "present",
        short_name: "present",
        lang: "uk",
        start_url: "/",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#ffffff",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      // the app shell only: there is no runtime caching, so API responses are never stored (FR-042)
      workbox: {
        clientsClaim: true,
        globPatterns: ["**/*.{js,css,html,png,svg,woff2}"],
        navigateFallbackDenylist: [/^\/api(\/|$)/],
      },
    }),
  ],
  // one .env at the repository root serves the web app and the API
  envDir: "../..",
  server: {
    proxy: { "/api": `http://localhost:${process.env.API_PORT ?? 3000}` },
  },
});
