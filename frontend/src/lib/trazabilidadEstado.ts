import type { DigiturnoTrazabilidadPaciente } from "../types";

/** Estados de trazabilidad por paciente (ciclo facturación vs autorizaciones). */
export const TRAZABILIDAD_ATENDIDO_MEDICO = "ATENDIDO_MEDICO";
export const TRAZABILIDAD_ATENDIDO_AUTORIZACIONES = "ATENDIDO_AUTORIZACIONES";
export const TRAZABILIDAD_PENDIENTE_MEDICO = "PENDIENTE_MEDICO";

export type TrazabilidadAreaFiltro = "TODOS" | "FACTURACION" | "AUTORIZACIONES";

export function rolAtencionFila(p: Pick<DigiturnoTrazabilidadPaciente, "rol_atencion" | "flujo_rol">): string {
  const raw = p.rol_atencion ?? p.flujo_rol ?? "";
  return raw.trim().toUpperCase();
}

export function filaCoincideAreaFiltro(
  p: Pick<DigiturnoTrazabilidadPaciente, "rol_atencion" | "flujo_rol">,
  area: TrazabilidadAreaFiltro,
): boolean {
  if (area === "TODOS") return true;
  return rolAtencionFila(p) === area;
}

export function esRolAtencionAutorizaciones(rol: string | null | undefined): boolean {
  return (rol ?? "").trim().toUpperCase() === "AUTORIZACIONES";
}

export function esAtendidoTrazabilidad(estado: string): boolean {
  return estado === TRAZABILIDAD_ATENDIDO_MEDICO || estado === TRAZABILIDAD_ATENDIDO_AUTORIZACIONES;
}

export function esAutorizacionesAtendido(estado: string): boolean {
  return estado === TRAZABILIDAD_ATENDIDO_AUTORIZACIONES;
}

export function etiquetaEstadoTrazabilidad(estado: string): string {
  if (estado === TRAZABILIDAD_ATENDIDO_AUTORIZACIONES) return "Atendido (Autorizaciones)";
  if (estado === TRAZABILIDAD_ATENDIDO_MEDICO) return "Atendido";
  if (estado === TRAZABILIDAD_PENDIENTE_MEDICO) return "Pendiente médico";
  return estado;
}

export function esLlamadoPrevioFicha(
  p: Pick<DigiturnoTrazabilidadPaciente, "llamado_previo">,
): boolean {
  return p.llamado_previo === true;
}

export function etiquetaOrigenAtencionPaciente(
  origen: string | null | undefined,
  llamadoPrevio?: boolean | null,
): string {
  if (llamadoPrevio) {
    return "Llamador (previo a ficha)";
  }
  switch ((origen ?? "").trim()) {
    case "llamador_agenda":
      return "Llamador";
    case "llamador_manual":
      return "Llamador (manual)";
    case "oracle_citest":
      return "Respaldo agenda (Oracle)";
    case "autorizaciones":
      return "Autorizaciones";
    case "pendiente":
      return "Pendiente";
    default:
      return "";
  }
}

export function esOrigenOracleCitest(origen: string | null | undefined): boolean {
  return (origen ?? "").trim() === "oracle_citest";
}

export function esOrigenLlamadorManual(origen: string | null | undefined): boolean {
  return (origen ?? "").trim() === "llamador_manual";
}