import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import "./index.css";

const RELOADED_BUILD_KEY = "reloaded_build";
const VERSION_POLL_MS = 60_000;

async function verifyLatestBuild(): Promise<void> {
  try {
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

window.addEventListener("focus", () => {
  void verifyLatestBuild();
});

window.addEventListener("pageshow", () => {
  void verifyLatestBuild();
});

window.setInterval(() => {
  void verifyLatestBuild();
}, VERSION_POLL_MS);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);