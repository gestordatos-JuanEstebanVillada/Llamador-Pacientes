import { useEffect, useRef, useState } from "react";

const FALLBACK_POLL_MS = 20_000;
const PRESENCE_PING_MS = 10_000;
const BACKOFF_INITIAL_MS = 1_000;
const BACKOFF_MAX_MS = 10_000;

export type DigiturnoColaWsStatus = "idle" | "connecting" | "open" | "reconnecting";

export interface DigiturnoColaWsEvent {
  type: string;
  sede_id?: number;
  sala_id?: number;
  action?: string;
  codigo_ficha?: string;
  ventanilla_id?: number;
  llamado_automatico?: boolean;
  tiempo_espera_segundos?: number;
  ventanilla_nombre?: string;
  ventanilla_numero?: string;
  usuario_saliente_id?: number | null;
  usuario_entrante_id?: number;
  usuario_entrante_username?: string;
  usuario_entrante_nombre?: string;
}

function wsUrl(salaId: number, token: string): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const params = new URLSearchParams({ token });
  return `${proto}://${window.location.host}/ws/digiturno/salas/${salaId}?${params.toString()}`;
}

/**
 * Un único WebSocket de cola Digiturno (facturación). Recepción no debe usar este hook.
 */
export function useDigiturnoColaWs(
  salaId: number | null,
  token: string | null,
  onColaActualizada: (event: DigiturnoColaWsEvent) => void,
  enabled = true,
  options?: {
    onOpen?: () => void;
    presencePayload?: () => Record<string, unknown> | null;
  },
): { status: DigiturnoColaWsStatus } {
  const [status, setStatus] = useState<DigiturnoColaWsStatus>("idle");
  const onColaRef = useRef(onColaActualizada);
  onColaRef.current = onColaActualizada;
  const onOpenRef = useRef(options?.onOpen);
  onOpenRef.current = options?.onOpen;
  const presencePayloadRef = useRef(options?.presencePayload);
  presencePayloadRef.current = options?.presencePayload;

  useEffect(() => {
    let isMounted = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let presenceTimer: number | null = null;
    let retryDelay = BACKOFF_INITIAL_MS;

    const clearReconnect = () => {
      if (reconnectTimer != null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const clearPoll = () => {
      if (pollTimer != null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const clearPresencePing = () => {
      if (presenceTimer != null) {
        window.clearInterval(presenceTimer);
        presenceTimer = null;
      }
    };

    const sendPresencePing = () => {
      if (ws?.readyState !== WebSocket.OPEN) return;
      const extra = presencePayloadRef.current?.() ?? {};
      ws.send(
        JSON.stringify({
          type: "ventanilla_presence_ping",
          ...extra,
        }),
      );
    };

    const scheduleReconnect = (connect: () => void) => {
      if (!isMounted || !token) return;
      clearReconnect();
      const delay = retryDelay;
      retryDelay = Math.min(retryDelay * 2, BACKOFF_MAX_MS);
      reconnectTimer = window.setTimeout(connect, delay);
    };

    const connect = () => {
      if (!isMounted || !enabled || salaId == null || !token) return;

      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.close();
        ws = null;
      }

      setStatus(retryDelay === BACKOFF_INITIAL_MS ? "connecting" : "reconnecting");

      ws = new WebSocket(wsUrl(salaId, token));

      ws.onopen = () => {
        if (!isMounted) return;
        retryDelay = BACKOFF_INITIAL_MS;
        setStatus("open");
        clearPresencePing();
        sendPresencePing();
        onOpenRef.current?.();
        presenceTimer = window.setInterval(sendPresencePing, PRESENCE_PING_MS);
      };

      ws.onmessage = (ev) => {
        if (!isMounted) return;
        try {
          const msg = JSON.parse(String(ev.data)) as DigiturnoColaWsEvent & { type?: string };
          if (!msg?.type || msg.type === "ping" || msg.type === "pong" || msg.type === "digiturno_ws_ready") {
            if (msg.type === "ping" && ws?.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "pong" }));
            }
            return;
          }
          if (
            msg.type === "digiturno_cola_actualizada" ||
            msg.type === "digiturno_llamado" ||
            msg.type === "ventanilla_config_actualizada" ||
            msg.type === "ventanilla_relevada" ||
            msg.type === "ventanillas_actualizadas"
          ) {
            onColaRef.current(msg);
          }
        } catch {
          /* ignore */
        }
      };

      ws.onclose = () => {
        if (!isMounted) return;
        if (ws) {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onclose = null;
          ws.onerror = null;
          ws = null;
        }
        if (!enabled || salaId == null || !token) {
          setStatus("idle");
          return;
        }
        setStatus("reconnecting");
        scheduleReconnect(connect);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    if (!enabled || salaId == null || !token) {
      setStatus("idle");
      return () => {
        isMounted = false;
        clearReconnect();
        clearPoll();
        clearPresencePing();
      };
    }

    retryDelay = BACKOFF_INITIAL_MS;
    connect();

    pollTimer = window.setInterval(() => {
      if (!isMounted) return;
      onColaRef.current({ type: "digiturno_cola_actualizada", sala_id: salaId });
    }, FALLBACK_POLL_MS);

    const kickResync = () => {
      if (!isMounted) return;
      onColaRef.current({ type: "digiturno_cola_actualizada", sala_id: salaId });
      if (ws?.readyState !== WebSocket.OPEN) {
        clearReconnect();
        retryDelay = BACKOFF_INITIAL_MS;
        connect();
      } else {
        sendPresencePing();
        onOpenRef.current?.();
      }
    };

    const onVisibility = () => {
      if (!isMounted || document.visibilityState !== "visible") return;
      kickResync();
    };

    const onFocus = () => kickResync();
    const onOnline = () => kickResync();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);

    return () => {
      isMounted = false;
      clearReconnect();
      clearPoll();
      clearPresencePing();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.close();
        ws = null;
      }
    };
  }, [salaId, token, enabled]);

  return { status };
}