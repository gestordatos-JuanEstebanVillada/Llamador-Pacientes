import { useCallback, useEffect, useRef, useState } from "react";

const BACKOFF_MS = [1_500, 3_000, 5_000] as const;
const FALLBACK_POLL_MS = 20_000;

export type DigiturnoColaWsStatus = "idle" | "connecting" | "open" | "reconnecting";

export interface DigiturnoColaWsEvent {
  type: string;
  sala_id?: number;
  action?: string;
  codigo_ficha?: string;
}

function wsUrl(salaId: number, token: string): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const params = new URLSearchParams({ token });
  return `${proto}://${window.location.host}/ws/digiturno/salas/${salaId}?${params.toString()}`;
}

/** WebSocket resiliente para cola Digiturno en recepción / facturación. */
export function useDigiturnoColaWs(
  salaId: number | null,
  token: string | null,
  onColaActualizada: (event: DigiturnoColaWsEvent) => void,
  enabled = true,
): { status: DigiturnoColaWsStatus } {
  const [status, setStatus] = useState<DigiturnoColaWsStatus>("idle");
  const onColaRef = useRef(onColaActualizada);
  onColaRef.current = onColaActualizada;

  const wsRef = useRef<WebSocket | null>(null);
  const retryRef = useRef(0);
  const reconnectTimerRef = useRef<number | undefined>(undefined);
  const pollTimerRef = useRef<number | undefined>(undefined);
  const mountedRef = useRef(true);

  const clearReconnect = useCallback(() => {
    if (reconnectTimerRef.current !== undefined) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = undefined;
    }
  }, []);

  const clearPoll = useCallback(() => {
    if (pollTimerRef.current !== undefined) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = undefined;
    }
  }, []);

  const handleColaMessage = useCallback((msg: DigiturnoColaWsEvent) => {
    if (msg.type === "digiturno_cola_actualizada" || msg.type === "digiturno_llamado") {
      onColaRef.current(msg);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled || !salaId || !token) {
      setStatus("idle");
      clearReconnect();
      clearPoll();
      wsRef.current?.close();
      wsRef.current = null;
      return;
    }

    const connect = () => {
      if (!mountedRef.current) return;
      clearPoll();
      wsRef.current?.close();
      setStatus(retryRef.current === 0 ? "connecting" : "reconnecting");

      const ws = new WebSocket(wsUrl(salaId, token));
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) return;
        retryRef.current = 0;
        setStatus("open");
        clearPoll();
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as DigiturnoColaWsEvent & { type?: string };
          if (!msg?.type || msg.type === "ping" || msg.type === "pong" || msg.type === "digiturno_ws_ready") {
            if (msg.type === "ping") {
              ws.send(JSON.stringify({ type: "pong" }));
            }
            return;
          }
          handleColaMessage(msg);
        } catch {
          /* ignore */
        }
      };

      ws.onclose = () => {
        if (!mountedRef.current) return;
        setStatus("reconnecting");
        clearPoll();
        pollTimerRef.current = window.setInterval(() => {
          onColaRef.current({ type: "digiturno_cola_actualizada", sala_id: salaId });
        }, FALLBACK_POLL_MS);

        const delay = BACKOFF_MS[Math.min(retryRef.current, BACKOFF_MS.length - 1)];
        retryRef.current += 1;
        clearReconnect();
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        onColaRef.current({ type: "digiturno_cola_actualizada", sala_id: salaId });
        if (wsRef.current?.readyState !== WebSocket.OPEN) {
          clearReconnect();
          connect();
        }
      }
    };
    const onFocus = () => onColaRef.current({ type: "digiturno_cola_actualizada", sala_id: salaId });

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);

    return () => {
      mountedRef.current = false;
      clearReconnect();
      clearPoll();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [salaId, token, enabled, clearReconnect, clearPoll, handleColaMessage]);

  return { status };
}