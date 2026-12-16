import type { DigiturnoTurno } from "../types";

/**
 * Fichas en espera visibles para la ventanilla activa en `/facturacion`.
 * Respeta reasignación exclusiva (`ventanilla_destino_id`).
 */
export function turnoVisibleEnColaVentanilla(
  turno: DigiturnoTurno,
  ventanillaId: number,
): boolean {
  if (!turno.es_reasignado) return true;
  const dest = turno.ventanilla_destino_id;
  if (dest == null) return true;
  return Number(dest) === Number(ventanillaId);
}

export function filtrarColaParaVentanilla(
  turnos: DigiturnoTurno[],
  ventanillaId: number,
): DigiturnoTurno[] {
  return turnos.filter((t) => turnoVisibleEnColaVentanilla(t, ventanillaId));
}