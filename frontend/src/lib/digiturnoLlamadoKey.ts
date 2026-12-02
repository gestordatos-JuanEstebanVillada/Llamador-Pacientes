import type { DigiturnoLlamadoEvent } from "../types";

/** Clave única por disparo WS (re-llamar en TV genera nuevo event_id / timestamp). */
export function digiturnoLlamadoEventKey(
  ev: Pick<DigiturnoLlamadoEvent, "turno_id" | "event_id" | "timestamp" | "fecha_expiracion_tv">,
): string {
  const suffix =
    ev.event_id ?? (ev.timestamp != null ? String(ev.timestamp) : ev.fecha_expiracion_tv);
  return `${ev.turno_id}-${suffix}`;
}