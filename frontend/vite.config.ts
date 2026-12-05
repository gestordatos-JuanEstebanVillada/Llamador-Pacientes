import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const buildId = Date.now().toString();

function writeVersionJsonPlugin() {
  return {
    name: "write-version-json",
    closeBundle() {
      const outDir = path.resolve(__dirname, "dist");
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(
        path.join(outDir, "version.json"),
        JSON.stringify({ buildId }),
        "utf8",
      );
    },
  };
}

export default defineConfig({
  define: {
    __APP_BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["img/logo.svg", "img/logo-liga-50.png", "ding-dong.mp3"],
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2,mp4,webmanifest}"],
        globIgnores: ["**/version.json"],
        maximumFileSizeToCacheInBytes: 30 * 1024 * 1024,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/version\.json$/],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts-cache",
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
      manifest: {
        name: "Llamador — Fundación La Liga",
        short_name: "Llamador",
        description: "Pantalla de llamado de pacientes",
        theme_color: "#e11d48",
        background_color: "#f8fafc",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "/img/logo.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
    }),
    writeVersionJsonPlugin(),
  ],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:3914",
      "/ws": { target: "ws://127.0.0.1:3914", ws: true },
    },
  },
});