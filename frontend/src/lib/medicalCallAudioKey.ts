import type { PatientCallEvent } from "../types";

/** Cada llamado o re-llamado médico puede sonar (no solo por call_id). */
export function medicalCallAudioKey(ev: PatientCallEvent): string {
  return `${ev.call_id}-${ev.fecha_llamada}`;
}