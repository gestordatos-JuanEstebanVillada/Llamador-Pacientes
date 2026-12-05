import { useEffect, useRef } from "react";

import { api } from "../lib/api";

const HEARTBEAT_MS = 20_000;

function releasePresenceKeepalive(token: string) {
  void fetch("/api/medicos/presencia", {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
    keepalive: true,
  });
}

export function useMedicoPresence(
  token: string | null,
  location: { sedeId: number; salaId: number; consultorioId: number } | null,
  enabled: boolean,
) {
  const tokenRef = useRef(token);
  tokenRef.current = token;

  useEffect(() => {
    if (!enabled || !token || !location) return;

    const body = {
      sede_id: location.sedeId,
      sala_id: location.salaId,
      consultorio_id: location.consultorioId,
    };

    let cancelled = false;

    const sendHeartbeat = () => {
      if (cancelled) return;
      void api.postMedicoPresencia(token, body).catch(() => {
        /* red intermitente; el siguiente intento renueva */
      });
    };

    sendHeartbeat();
    const interval = window.setInterval(sendHeartbeat, HEARTBEAT_MS);

    const onPageHide = () => {
      releasePresenceKeepalive(token);
    };

    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
      const t = tokenRef.current;
      if (t) {
        void api.deleteMedicoPresencia(t).catch(() => releasePresenceKeepalive(t));
      }
    };
  }, [
    enabled,
    token,
    location?.sedeId,
    location?.salaId,
    location?.consultorioId,
  ]);
}