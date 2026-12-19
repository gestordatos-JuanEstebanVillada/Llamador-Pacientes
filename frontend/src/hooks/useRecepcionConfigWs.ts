import { useEffect, useRef } from "react";

function wsUrl(token: string): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const params = new URLSearchParams({ token });
  return `${proto}://${window.location.host}/ws/digiturno/recepcion-config?${params.toString()}`;
}

export function useRecepcionConfigWs(
  token: string | null,
  username: string | null,
  onConfigUpdated: () => void,
) {
  const onUpdateRef = useRef(onConfigUpdated);
  onUpdateRef.current = onConfigUpdated;
  const userNorm = (username ?? "").trim().toUpperCase();

  useEffect(() => {
    if (!token || !userNorm) return;
    let cancelled = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | undefined;
    let debounceTimer: number | undefined;

    const scheduleRefetch = (targetUser: string | null | undefined) => {
      if (targetUser && targetUser !== userNorm) return;
      if (debounceTimer !== undefined) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        onUpdateRef.current();
      }, 400);
    };

    const connect = () => {
      if (cancelled) return;
      ws = new WebSocket(wsUrl(token));

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as {
            type?: string;
            username?: string | null;
          };
          if (msg.type === "recepcion_config_actualizada") {
            scheduleRefetch(msg.username);
          }
        } catch {
          /* ignore */
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        retryTimer = window.setTimeout(connect, 2500);
      };

      ws.onerror = () => ws?.close();
    };

    connect();

    return () => {
      cancelled = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      if (debounceTimer !== undefined) window.clearTimeout(debounceTimer);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [token, userNorm]);
}