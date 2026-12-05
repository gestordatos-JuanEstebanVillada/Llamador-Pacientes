import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import "./index.css";

async function verifyLatestBuild(): Promise<void> {
  try {
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    }

    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return;

    const data = (await res.json()) as { buildId?: string };
    if (!data.buildId || data.buildId === __APP_BUILD_ID__) return;
    if (sessionStorage.getItem("reloaded_build") === data.buildId) return;

    sessionStorage.setItem("reloaded_build", data.buildId);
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

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);