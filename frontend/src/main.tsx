import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import "./index.css";

const RELOADED_BUILD_KEY = "app_reloaded_build";

async function verifyLatestBuild(): Promise<void> {
  try {
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    }

    if ("caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }

    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return;

    const data = (await res.json()) as { buildId?: string };
    if (!data.buildId || data.buildId === __APP_BUILD_ID__) return;
    if (sessionStorage.getItem(RELOADED_BUILD_KEY) === data.buildId) return;

    sessionStorage.setItem(RELOADED_BUILD_KEY, data.buildId);
    window.location.reload();
  } catch {
    /* sin version.json (dev) o error de red */
  }
}

void verifyLatestBuild();

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    void verifyLatestBuild();
  }
});

// Chrome puede restaurar la página desde bfcache sin volver a ejecutar el script.
window.addEventListener("pageshow", (e) => {
  if (e.persisted) void verifyLatestBuild();
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);