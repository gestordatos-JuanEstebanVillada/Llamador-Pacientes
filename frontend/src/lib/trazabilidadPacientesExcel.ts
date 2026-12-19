import * as XLSX from "xlsx";

import { api } from "./api";
import { formatDigiturnoDateTimeSecondsBogota } from "./dateBogota";
import { formatDurationMinutesSeconds } from "./formatDuration";
import {
  esAutorizacionesAtendido,
  esOrigenOracleCitest,
  etiquetaEstadoTrazabilidad,
  etiquetaOrigenAtencionPaciente,
} from "./trazabilidadEstado";
import type { DigiturnoTrazabilidadPaciente } from "../types";

const HEADERS = [
  "Ficha",
  "Paciente",
  "Cédula",
  "Sede",
  "Sala / Piso",
  "Letra / EPS",
  "Prioridad",
  "Hora Recepción",
  "Usuario Recepción",
  "Ventanilla",
  "Usuario Facturador",
  "Nombre Facturador",
  "Hora Inicio Facturación",
  "Hora Fin Facturación",
  "Tiempo Rec. → Fact.",
  "Médico",
  "Hora Llamado Médico",
  "Tiempo Fact. → Médico",
  "Tiempo Total",
  "Estado",
  "ORIGEN ATENCIÓN",
  "CITEST",
  "HORA CITA (CITHOR)",
  "DURACIÓN CITA (CITDUR)",
  "AVISO BLINDAJE",
] as const;

function fmtDt(iso: string | null | undefined): string {
  if (!iso) return "";
  return formatDigiturnoDateTimeSecondsBogota(iso);
}

function fmtDur(sec: number | null | undefined): string {
  if (sec == null) return "";
  return formatDurationMinutesSeconds(sec);
}

function letraEps(p: DigiturnoTrazabilidadPaciente): string {
  const letra = (p.letra ?? "").trim();
  const eps = (p.eps_nombre ?? "").trim();
  if (letra && eps) return `${letra} · ${eps}`;
  return letra || eps;
}

function estadoLabel(estado: string): string {
  return etiquetaEstadoTrazabilidad(estado);
}

function recepcionUsuario(p: DigiturnoTrazabilidadPaciente): string {
  if (p.recepcionista_nombre && p.recepcionista_usuario) {
    return `${p.recepcionista_nombre} (@${p.recepcionista_usuario})`;
  }
  return p.recepcionista_nombre ?? p.recepcionista_usuario ?? "";
}

function horaInicioFact(p: DigiturnoTrazabilidadPaciente): string {
  return fmtDt(p.hora_facturacion ?? p.hora_inicio_facturacion);
}

export function trazabilidadPacienteToExcelRow(p: DigiturnoTrazabilidadPaciente): Record<string, string> {
  const autCerrado = esAutorizacionesAtendido(p.estado_trazabilidad);
  return {
    Ficha: p.ficha,
    Paciente: p.paciente_nombre?.trim() || "Sin nombre registrado",
    Cédula: p.cedula,
    Sede: p.sede_nombre,
    "Sala / Piso": p.sala_nombre ?? "",
    "Letra / EPS": letraEps(p),
    Prioridad: p.prioridad_nombre ?? "",
    "Hora Recepción": fmtDt(p.hora_recepcion),
    "Usuario Recepción": recepcionUsuario(p),
    Ventanilla: p.ventanilla_nombre ?? "",
    "Usuario Facturador": p.facturador_usuario ?? "",
    "Nombre Facturador": p.facturador_nombre ?? "",
    "Hora Inicio Facturación": horaInicioFact(p),
    "Hora Fin Facturación": fmtDt(p.hora_fin_facturacion),
    "Tiempo Rec. → Fact.": autCerrado
      ? `${fmtDur(p.demora_recepcion_facturacion_seg)} (Autorizaciones)`
      : fmtDur(p.demora_recepcion_facturacion_seg),
    Médico: autCerrado ? "No aplica" : (p.medico_nombre ?? ""),
    "Hora Llamado Médico": autCerrado ? "" : fmtDt(p.hora_llamado_medico),
    "Tiempo Fact. → Médico": autCerrado
      ? "No aplica"
      : esOrigenOracleCitest(p.origen_atencion)
        ? p.cithor_texto
          ? `Cita: ${p.cithor_texto}`
          : "Solo médico (sin hora)"
        : p.llamado_previo
          ? "Llamado previo"
          : fmtDur(p.demora_facturacion_medico_seg),
    "Tiempo Total":
      esOrigenOracleCitest(p.origen_atencion) || p.llamado_previo ? "" : fmtDur(p.tiempo_total_seg),
    Estado: estadoLabel(p.estado_trazabilidad),
    "ORIGEN ATENCIÓN": etiquetaOrigenAtencionPaciente(p.origen_atencion, p.llamado_previo),
    CITEST: p.citest ?? "",
    "HORA CITA (CITHOR)": p.cithor_texto ?? "",
    "DURACIÓN CITA (CITDUR)": p.citdur_texto ?? "",
    "AVISO BLINDAJE": p.aviso_blindaje ?? "",
  };
}

function sheetFromRows(rows: DigiturnoTrazabilidadPaciente[]) {
  const objects = rows.map(trazabilidadPacienteToExcelRow);
  const ws = XLSX.utils.json_to_sheet(objects, { header: [...HEADERS] });
  const colWidths = HEADERS.map((h) => {
    const maxCell = objects.reduce((m, row) => Math.max(m, String(row[h] ?? "").length), h.length);
    return { wch: Math.min(48, Math.max(10, maxCell + 2)) };
  });
  ws["!cols"] = colWidths;
  return ws;
}

function triggerDownload(wb: XLSX.WorkBook, filename: string) {
  XLSX.writeFile(wb, filename);
}

export function downloadTrazabilidadPacientesExcel(rows: DigiturnoTrazabilidadPaciente[], filename: string) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheetFromRows(rows), "Trazabilidad");
  triggerDownload(wb, filename);
}

export function downloadTrazabilidadPacienteModalExcel(
  rows: DigiturnoTrazabilidadPaciente[],
  cedula: string,
  ficha: string,
) {
  const safeCed = (cedula || "sin_cedula").replace(/[^\w-]+/g, "_");
  const safeFicha = ficha.replace(/[^\w-]+/g, "_");
  downloadTrazabilidadPacientesExcel(rows, `Trazabilidad_${safeCed}_${safeFicha}.xlsx`);
}

export function downloadTrazabilidadPacientesListExcel(
  rows: DigiturnoTrazabilidadPaciente[],
  fechaInicio: string,
  fechaFin: string,
) {
  downloadTrazabilidadPacientesExcel(rows, `Trazabilidad_Pacientes_${fechaInicio}_${fechaFin}.xlsx`);
}

export type TrazabilidadPacientesFetchParams = {
  fechaInicio: string;
  fechaFin: string;
  sedeId?: number;
  medicoId?: number;
  estado?: string;
  search?: string;
};

export async function fetchAllTrazabilidadPacientes(
  token: string,
  params: TrazabilidadPacientesFetchParams & { refresh?: boolean },
): Promise<DigiturnoTrazabilidadPaciente[]> {
  const res = await api.digiturno.trazabilidadPacientes(token, {
    ...params,
    estado: params.estado ?? "TODOS",
    listaCompleta: true,
    refresh: params.refresh,
  });
  return res.items ?? res.data ?? [];
}