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
    // Genera un /sw.js autodestructivo (desregistra el SW viejo y borra cachés).
    // injectRegister:false evita que las páginas nuevas vuelvan a registrarlo (bucle de recargas).
    VitePWA({
      selfDestroying: true,
      injectRegister: false,
      manifest: false,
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