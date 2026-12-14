import type { PatientCallEvent } from "../types";

/** Clave única por llamado o re-llamado médico (deduplica eco WS + catch-up). */
export function medicalCallAudioKey(ev: PatientCallEvent): string {
  const raw = String(ev.fecha_llamada ?? "").trim();
  const ms = Date.parse(raw);
  const stamp = Number.isFinite(ms) ? String(ms) : raw;
  return `${ev.call_id}|${stamp}`;
}