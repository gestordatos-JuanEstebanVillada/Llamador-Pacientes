import * as XLSX from "xlsx";

import { api } from "./api";
import { formatDigiturnoDateTimeSecondsBogota } from "./dateBogota";
import { formatDurationMinutesSeconds } from "./formatDuration";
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
  if (estado === "ATENDIDO_MEDICO") return "Atendido";
  if (estado === "PENDIENTE_MEDICO") return "Pendiente médico";
  return estado;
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
  const ciclo = p.tiempo_total_ciclo_seg ?? p.tiempo_total_seg;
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
    "Tiempo Rec. → Fact.": fmtDur(p.demora_recepcion_facturacion_seg),
    Médico: p.medico_nombre ?? "",
    "Hora Llamado Médico": fmtDt(p.hora_llamado_medico),
    "Tiempo Fact. → Médico": fmtDur(p.demora_facturacion_medico_seg),
    "Tiempo Total": fmtDur(ciclo),
    Estado: estadoLabel(p.estado_trazabilidad),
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
  params: TrazabilidadPacientesFetchParams,
): Promise<DigiturnoTrazabilidadPaciente[]> {
  const pageSize = 500;
  let page = 1;
  const all: DigiturnoTrazabilidadPaciente[] = [];
  for (;;) {
    const res = await api.digiturno.trazabilidadPacientes(token, { ...params, page, pageSize });
    const rows = res.items ?? res.data ?? [];
    all.push(...rows);
    if (page >= res.total_pages || rows.length === 0) break;
    page += 1;
  }
  return all;
}