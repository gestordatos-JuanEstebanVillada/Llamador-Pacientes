import { parseDigiturnoTimestamp } from "./dateBogota";
import type { DigiturnoTurno } from "../types";

/** Misma regla que `es_prioritaria_cola_facturacion` en backend. */
export function esPrioritariaColaFacturacion(turno: DigiturnoTurno): boolean {
  if (turno.es_prioritaria === true) return true;
  if (turno.es_prioritaria === false) return false;
  if (turno.tiene_tiempo_limite) return true;
  const prioridadBase = (turno.prioridad_nombre ?? "").trim().toUpperCase();
  const prioridadEtiq = (turno.prioridad_etiqueta ?? "").trim().toUpperCase();
  if (prioridadBase && prioridadBase !== "GENERAL") return true;
  if (prioridadEtiq && prioridadEtiq !== "GENERAL") return true;
  return false;
}

function recepcionMs(turno: DigiturnoTurno): number {
  if (!turno.fecha_recepcion) return 0;
  return parseDigiturnoTimestamp(turno.fecha_recepcion).getTime();
}

function sortKeyColaFacturacion(turno: DigiturnoTurno): [number, number, number, number] {
  const ts = recepcionMs(turno) / 1000;
  const fichaId = turno.id;
  if (esPrioritariaColaFacturacion(turno)) {
    return [0, 0, -ts, -fichaId];
  }
  const codigo = (turno.codigo_ficha ?? "").trim().toUpperCase();
  const esS3 = codigo.startsWith("S3") ? 0 : 1;
  return [1, esS3, ts, fichaId];
}

function cmpKey(a: [number, number, number, number], b: [number, number, number, number]): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  if (a[2] !== b[2]) return a[2] - b[2];
  return a[3] - b[3];
}

/** Orden idéntico al backend (`sort_key_cola_facturacion`). */
export function ordenarColaFacturacion(turnos: DigiturnoTurno[]): DigiturnoTurno[] {
  return [...turnos].sort((a, b) => cmpKey(sortKeyColaFacturacion(a), sortKeyColaFacturacion(b)));
}