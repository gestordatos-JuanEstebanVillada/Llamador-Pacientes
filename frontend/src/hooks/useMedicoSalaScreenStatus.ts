import { useEffect, useState } from "react";

import type { MedicoWsMessage, ScreenStatusEvent } from "../types";

const BACKOFF_INITIAL_MS = 1_500;
const BACKOFF_MAX_MS = 15_000;

function medicoWsUrl(salaId: number, token: string): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const params = new URLSearchParams({ token });
  return `${proto}://${window.location.host}/ws/medicos/salas/${salaId}?${params.toString()}`;
}

function parseScreenStatus(raw: unknown): ScreenStatusEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const msg = raw as MedicoWsMessage;
  if (msg.type !== "screen_status") return null;
  return msg;
}

interface Options {
  salaId: number;
  token: string;
  enabled: boolean;
}

export function useMedicoSalaScreenStatus({ salaId, token, enabled }: Options) {
  const [screenOnline, setScreenOnline] = useState(false);
  const [activeScreens, setActiveScreens] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!enabled || !salaId || !token) return;

    let isMounted = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let retryDelay = BACKOFF_INITIAL_MS;

    const applyStatus = (event: ScreenStatusEvent) => {
      setScreenOnline(event.online);
      setActiveScreens(event.active_screens);
    };

    const clearReconnect = () => {
      if (reconnectTimer != null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const connect = () => {
      if (!isMounted) return;

      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.close();
        ws = null;
      }

      ws = new WebSocket(medicoWsUrl(salaId, token));

      ws.onopen = () => {
        if (!isMounted) return;
        retryDelay = BACKOFF_INITIAL_MS;
        setWsConnected(true);
      };

      ws.onmessage = (ev) => {
        if (!isMounted) return;
        try {
          const raw = ev.data;
          if (typeof raw === "string" && raw.trim().toLowerCase() === "pong") return;
          const msg = JSON.parse(raw) as MedicoWsMessage;
          if (msg.type === "pong") return;
          if (msg.type === "ping") {
            if (ws?.readyState === WebSocket.OPEN) ws.send("ping");
            return;
          }
          const status = parseScreenStatus(msg);
          if (status) applyStatus(status);
        } catch {
          /* ignore */
        }
      };

      ws.onclose = () => {
        if (!isMounted) return;
        setWsConnected(false);
        if (ws) {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onclose = null;
          ws.onerror = null;
          ws = null;
        }
        if (!enabled || !salaId || !token) return;
        clearReconnect();
        const delay =
          typeof navigator !== "undefined" && !navigator.onLine
            ? BACKOFF_INITIAL_MS
            : retryDelay;
        retryDelay = Math.min(retryDelay * 2, BACKOFF_MAX_MS);
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      isMounted = false;
      clearReconnect();
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.close();
        ws = null;
      }
    };
  }, [enabled, salaId, token]);

  const canCall = browserOnline && screenOnline;

  return { screenOnline, activeScreens, browserOnline, wsConnected, canCall };
}

export const MEDICO_NO_INTERNET_MSG =
  "No se puede llamar al paciente porque no hay conexión a internet.";