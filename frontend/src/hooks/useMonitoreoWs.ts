import { useEffect, useRef, useState } from "react";

function monitoreoWsUrl(token: string) {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const params = new URLSearchParams({ token });
  return `${proto}://${window.location.host}/ws/admin/digiturno/monitoreo?${params.toString()}`;
}

export type MonitoreoWsStatus = "live" | "reconnecting" | "historic";

export function useMonitoreoWs(
  token: string,
  esHoy: boolean,
  onRefresh: () => void,
): MonitoreoWsStatus {
  const [status, setStatus] = useState<MonitoreoWsStatus>(esHoy ? "reconnecting" : "historic");
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    if (!esHoy) {
      setStatus("historic");
      return;
    }
    let ws: WebSocket | null = null;
    let disposed = false;
    let reconnectTimer: number | null = null;
    let retryDelay = 1_000;

    const connect = () => {
      if (disposed) return;
      setStatus("reconnecting");
      ws = new WebSocket(monitoreoWsUrl(token));
      ws.onopen = () => {
        retryDelay = 1_000;
        setStatus("live");
        onRefreshRef.current();
      };
      ws.onclose = () => {
        if (disposed) return;
        setStatus("reconnecting");
        const delay = retryDelay;
        retryDelay = Math.min(retryDelay * 2, 10_000);
        reconnectTimer = window.setTimeout(connect, delay);
      };
      ws.onerror = () => ws?.close();
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as { type?: string };
          if (msg.type === "MONITOREO_ACTUALIZADO") {
            onRefreshRef.current();
          }
        } catch {
          /* ignore */
        }
      };
    };

    const kick = () => {
      if (disposed) return;
      if (ws?.readyState === WebSocket.OPEN) {
        onRefreshRef.current();
        return;
      }
      if (reconnectTimer != null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      retryDelay = 1_000;
      ws?.close();
      connect();
    };

    connect();

    const onVisibility = () => {
      if (document.visibilityState === "visible") kick();
    };
    const onOnline = () => kick();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      if (reconnectTimer != null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [token, esHoy]);

  return status;
}