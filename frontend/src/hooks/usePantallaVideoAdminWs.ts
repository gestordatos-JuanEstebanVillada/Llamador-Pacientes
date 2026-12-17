import { useCallback, useEffect, useRef } from "react";

import type { PantallaVideoAdminState } from "../types";

function wsUrl(token: string): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const params = new URLSearchParams({ token });
  return `${proto}://${window.location.host}/ws/admin/pantalla-video?${params.toString()}`;
}

export function usePantallaVideoAdminWs(
  token: string | null,
  onSnapshot: (state: PantallaVideoAdminState) => void,
  onConfigPulse?: () => void,
) {
  const onSnapshotRef = useRef(onSnapshot);
  onSnapshotRef.current = onSnapshot;
  const onPulseRef = useRef(onConfigPulse);
  onPulseRef.current = onConfigPulse;

  const mergeSnapshot = useCallback((incoming: PantallaVideoAdminState) => {
    onSnapshotRef.current(incoming);
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | undefined;

    const connect = () => {
      if (cancelled) return;
      ws = new WebSocket(wsUrl(token));

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as {
            type?: string;
            data?: PantallaVideoAdminState;
          };
          if (msg.type === "pantalla_video_status" && msg.data) {
            mergeSnapshot(msg.data);
          }
          if (msg.type === "pantalla_video_updated") {
            onPulseRef.current?.();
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
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [token, mergeSnapshot]);
}