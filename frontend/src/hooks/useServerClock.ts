import { useEffect, useRef, useState } from "react";

/**
 * Reloj compartido: estima `server now` con `server_now` + `performance.now()`.
 * El HH:MM:SS de cada tarjeta usa su propio `estado_desde` (no se reinicia al actualizar `server_now`).
 */
export function useServerClock(serverNowIso: string | null) {
  const anchor = useRef({ perf: 0, serverMs: 0 });
  const [, tick] = useState(0);

  useEffect(() => {
    if (!serverNowIso) return;
    const nextMs = new Date(serverNowIso).getTime();
    if (!Number.isFinite(nextMs)) return;
    anchor.current = {
      perf: performance.now(),
      serverMs: nextMs,
    };
  }, [serverNowIso]);

  useEffect(() => {
    const id = window.setInterval(() => tick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const nowMs = () => {
    const { perf, serverMs } = anchor.current;
    if (!serverMs) return Date.now();
    return serverMs + (performance.now() - perf);
  };

  const elapsedSeg = (desdeIso: string | null | undefined) => {
    if (!desdeIso) return 0;
    const desde = new Date(desdeIso).getTime();
    return Math.max(0, Math.floor((nowMs() - desde) / 1000));
  };

  const formatHms = (sec: number) => {
    const s = Math.max(0, sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
    return `${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  };

  return { elapsedSeg, formatHms, nowMs };
}