import * as XLSX from "xlsx";

import {
  bogotaFechaHoraPartsFromIso,
  parseDigiturnoTimestamp,
  type BogotaFechaHoraParts,
} from "./dateBogota";
import { formatDurationMinutesSeconds } from "./formatDuration";
import type {
  ProduccionFacturacionFacturadorRow,
  ProduccionFacturacionResponse,
  ProduccionFacturacionTurnoDetalle,
} from "../types";

export type ProduccionExcelFiltros = {
  fechaInicio: string;
  fechaFin: string;
  sedeLabel?: string;
  salaLabel?: string;
};

type CellValue = string | number | null | undefined;

const ESTADOS_LLAMADO = new Set([
  "LLAMADO_FACTURACION",
  "EN_ATENCION_FACTURACION",
  "ESPERA_MEDICO",
  "FINALIZADO",
  "NO_PRESENTADO",
]);

function esLlamadoTurno(t: ProduccionFacturacionTurnoDetalle): boolean {
  if (t.hora_llamado) return true;
  if (t.hora_fin_facturacion) return true;
  return ESTADOS_LLAMADO.has(String(t.estado || "").toUpperCase());
}

function esFacturado(t: ProduccionFacturacionTurnoDetalle): boolean {
  return !!t.hora_fin_facturacion;
}

function secBetween(finIso: string | null, iniIso: string | null): number | null {
  if (!finIso || !iniIso) return null;
  const fin = parseDigiturnoTimestamp(finIso).getTime();
  const ini = parseDigiturnoTimestamp(iniIso).getTime();
  if (Number.isNaN(fin) || Number.isNaN(ini)) return null;
  const sec = Math.round((fin - ini) / 1000);
  return sec >= 0 ? sec : null;
}

function horaHms(iso: string | null | undefined): string {
  return bogotaFechaHoraPartsFromIso(iso)?.hora ?? "";
}

function refPartsTurno(t: ProduccionFacturacionTurnoDetalle): BogotaFechaHoraParts | null {
  const ref = t.hora_llamado ?? t.hora_recepcion ?? t.hora_fin_facturacion;
  return bogotaFechaHoraPartsFromIso(ref);
}

function estadoFinalLabel(estado: string): string {
  const u = String(estado || "").toUpperCase();
  const map: Record<string, string> = {
    FINALIZADO: "Facturado",
    NO_PRESENTADO: "No presentado",
    EN_ATENCION_FACTURACION: "En atención",
    LLAMADO_FACTURACION: "Llamado",
    ESPERA_MEDICO: "Espera médico",
  };
  return map[u] ?? (estado || "—");
}

function promedioSeg(secs: number[]): number | null {
  if (!secs.length) return null;
  return Math.round(secs.reduce((a, b) => a + b, 0) / secs.length);
}

function periodLine(filtros: ProduccionExcelFiltros): string {
  const sede = filtros.sedeLabel?.trim() || "Todas";
  const sala = filtros.salaLabel?.trim() || "Todas";
  return `Período: ${filtros.fechaInicio} al ${filtros.fechaFin} · Zona horaria: America/Bogota · Sede: ${sede} · Sala / Piso: ${sala}`;
}

function colWidthsFromAoa(aoa: CellValue[][], minFromRow: number): XLSX.ColInfo[] {
  const maxCols = aoa.reduce((m, row) => Math.max(m, row.length), 0);
  const widths: number[] = [];
  for (let c = 0; c < maxCols; c++) {
    let maxLen = 8;
    for (let r = minFromRow; r < aoa.length; r++) {
      const cell = aoa[r]?.[c];
      if (cell == null || cell === "") continue;
      maxLen = Math.max(maxLen, String(cell).length);
    }
    widths.push(Math.min(56, Math.max(10, maxLen + 2)));
  }
  return widths.map((wch) => ({ wch }));
}

function buildSheet(
  title: string,
  filtros: ProduccionExcelFiltros,
  headers: string[],
  dataRows: CellValue[][],
  numericColIndexes: number[],
  totalRow?: CellValue[] | null,
): XLSX.WorkSheet {
  const HEADER_ROW = 3;
  const aoa: CellValue[][] = [[title], [periodLine(filtros)], [], headers, ...dataRows];
  if (totalRow) aoa.push(totalRow);

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  const lastRow = HEADER_ROW + dataRows.length + (totalRow ? 1 : 0);
  ws["!autofilter"] = {
    ref: XLSX.utils.encode_range({
      s: { r: HEADER_ROW, c: 0 },
      e: { r: lastRow, c: headers.length - 1 },
    }),
  };

  const markNumeric = (rowIndex: number, row: CellValue[]) => {
    for (const c of numericColIndexes) {
      const val = row[c];
      if (typeof val === "number" && !Number.isNaN(val)) {
        const addr = XLSX.utils.encode_cell({ r: rowIndex, c });
        const cell = ws[addr];
        if (cell) cell.t = "n";
      }
    }
  };

  for (let i = 0; i < dataRows.length; i++) {
    markNumeric(HEADER_ROW + 1 + i, dataRows[i]!);
  }
  if (totalRow) {
    markNumeric(lastRow, totalRow);
  }

  ws["!cols"] = colWidthsFromAoa(aoa, HEADER_ROW);
  return ws;
}

function compareDayKey(a: string, b: string): number {
  return a.localeCompare(b);
}

// —— Hoja 1: Resumen diario por facturador ——

type DailyFacKey = string;

function buildResumenDiarioRows(facturadores: ProduccionFacturacionFacturadorRow[]): {
  rows: CellValue[][];
  totalRow: CellValue[];
} {
  type Agg = {
    parts: BogotaFechaHoraParts;
    nombre: string;
    username: string;
    ubicaciones: Set<string>;
    primerLlamadoIso: string | null;
    ultimoCierreIso: string | null;
    pacientesLlamados: Set<number>;
    totalLlamados: number;
    rellamados: number;
    facturados: number;
    noPresentados: number;
    atencionSecs: number[];
    productivoSeg: number;
    desconexiones: number;
    desconexionSeg: number;
  };

  const map = new Map<DailyFacKey, Agg>();

  const touch = (uid: number, parts: BogotaFechaHoraParts, f: ProduccionFacturacionFacturadorRow): Agg => {
    const key = `${uid}|${parts.dayKey}`;
    let agg = map.get(key);
    if (!agg) {
      agg = {
        parts,
        nombre: f.nombre_completo,
        username: f.username,
        ubicaciones: new Set(),
        primerLlamadoIso: null,
        ultimoCierreIso: null,
        pacientesLlamados: new Set(),
        totalLlamados: 0,
        rellamados: 0,
        facturados: 0,
        noPresentados: 0,
        atencionSecs: [],
        productivoSeg: 0,
        desconexiones: 0,
        desconexionSeg: 0,
      };
      map.set(key, agg);
    }
    return agg;
  };

  for (const f of facturadores) {
    for (const t of f.turnos_detalle) {
      const parts = refPartsTurno(t);
      if (!parts) continue;
      const agg = touch(f.usuario_id, parts, f);

      const ubi = [t.sede, t.sala, t.ventanilla ?? ""].filter(Boolean).join(" · ");
      if (ubi) agg.ubicaciones.add(ubi);

      if (t.hora_llamado) {
        const ms = parseDigiturnoTimestamp(t.hora_llamado).getTime();
        const prev = agg.primerLlamadoIso
          ? parseDigiturnoTimestamp(agg.primerLlamadoIso).getTime()
          : Infinity;
        if (ms < prev) agg.primerLlamadoIso = t.hora_llamado;
      }
      const cierreIso = t.hora_fin_facturacion ?? t.hora_llamado;
      if (cierreIso) {
        const ms = parseDigiturnoTimestamp(cierreIso).getTime();
        const prev = agg.ultimoCierreIso
          ? parseDigiturnoTimestamp(agg.ultimoCierreIso).getTime()
          : -Infinity;
        if (ms > prev) agg.ultimoCierreIso = cierreIso;
      }

      if (esLlamadoTurno(t)) {
        agg.pacientesLlamados.add(t.turno_id);
        agg.totalLlamados += Math.max(1, t.llamados_turno);
        agg.rellamados += Math.max(0, t.llamados_turno - 1);
      }
      if (esFacturado(t)) agg.facturados += 1;
      if (String(t.estado).toUpperCase() === "NO_PRESENTADO") agg.noPresentados += 1;
      if (t.duracion_atencion_seg != null) {
        agg.atencionSecs.push(t.duracion_atencion_seg);
        agg.productivoSeg += t.duracion_atencion_seg;
      }
    }

    for (const d of f.desconexiones_detalle ?? []) {
      const parts = bogotaFechaHoraPartsFromIso(d.hora_inicio);
      if (!parts) continue;
      const agg = touch(f.usuario_id, parts, f);
      agg.desconexiones += 1;
      if (d.duracion_seg != null) agg.desconexionSeg += d.duracion_seg;
    }
  }

  const sorted = [...map.entries()].sort((a, b) => {
    const day = compareDayKey(a[1].parts.dayKey, b[1].parts.dayKey);
    if (day !== 0) return day;
    return a[1].nombre.localeCompare(b[1].nombre, "es");
  });

  const rows: CellValue[][] = [];
  let sumLlamados = 0;
  let sumRellamados = 0;
  let sumFacturados = 0;
  let sumNp = 0;
  let sumDescon = 0;
  let sumDesconSeg = 0;
  let sumProductivo = 0;

  for (const [, agg] of sorted) {
    const pacLlamados = agg.pacientesLlamados.size;
    const efectividad =
      pacLlamados > 0 ? Math.round((agg.facturados / pacLlamados) * 1000) / 10 : 0;
    const prom = promedioSeg(agg.atencionSecs);

    sumLlamados += agg.totalLlamados;
    sumRellamados += agg.rellamados;
    sumFacturados += agg.facturados;
    sumNp += agg.noPresentados;
    sumDescon += agg.desconexiones;
    sumDesconSeg += agg.desconexionSeg;
    sumProductivo += agg.productivoSeg;

    rows.push([
      agg.parts.fecha,
      agg.parts.anio,
      agg.parts.mes,
      agg.parts.dia,
      agg.nombre,
      `@${agg.username}`,
      [...agg.ubicaciones].join(" | "),
      horaHms(agg.primerLlamadoIso),
      horaHms(agg.ultimoCierreIso),
      agg.totalLlamados,
      agg.rellamados,
      agg.facturados,
      agg.noPresentados,
      efectividad,
      prom != null ? formatDurationMinutesSeconds(prom) : "",
      agg.desconexiones,
      agg.desconexionSeg > 0 ? formatDurationMinutesSeconds(agg.desconexionSeg) : "",
      agg.productivoSeg > 0 ? formatDurationMinutesSeconds(agg.productivoSeg) : "",
    ]);
  }

  const totalRow: CellValue[] = [
    "",
    "",
    "",
    "",
    "TOTAL GENERAL",
    "",
    "",
    "",
    "",
    sumLlamados,
    sumRellamados,
    sumFacturados,
    sumNp,
    "",
    "",
    sumDescon,
    sumDesconSeg > 0 ? formatDurationMinutesSeconds(sumDesconSeg) : "",
    sumProductivo > 0 ? formatDurationMinutesSeconds(sumProductivo) : "",
  ];

  return { rows, totalRow };
}

// —— Hoja 2: Actividad por ubicación (diaria) ——

function buildUbicacionDiariaRows(facturadores: ProduccionFacturacionFacturadorRow[]): CellValue[][] {
  type Key = string;
  type Agg = {
    parts: BogotaFechaHoraParts;
    nombre: string;
    username: string;
    sede: string;
    sala: string;
    ventanilla: string;
    inicioMs: number | null;
    finMs: number | null;
    inicioIso: string | null;
    finIso: string | null;
    llamados: number;
    facturados: number;
    noPresentados: number;
    atencionSecs: number[];
    productivoSeg: number;
  };

  const map = new Map<Key, Agg>();

  for (const f of facturadores) {
    for (const t of f.turnos_detalle) {
      const parts = refPartsTurno(t);
      if (!parts) continue;
      const vent = t.ventanilla ?? "";
      const key = `${f.usuario_id}|${parts.dayKey}|${t.sede}|${t.sala}|${vent}`;
      let agg = map.get(key);
      if (!agg) {
        agg = {
          parts,
          nombre: f.nombre_completo,
          username: f.username,
          sede: t.sede,
          sala: t.sala,
          ventanilla: vent,
          inicioMs: null,
          finMs: null,
          inicioIso: null,
          finIso: null,
          llamados: 0,
          facturados: 0,
          noPresentados: 0,
          atencionSecs: [],
          productivoSeg: 0,
        };
        map.set(key, agg);
      }

      const actividadIso = t.hora_llamado ?? t.hora_recepcion ?? t.hora_fin_facturacion;
      if (actividadIso) {
        const ms = parseDigiturnoTimestamp(actividadIso).getTime();
        if (agg.inicioMs == null || ms < agg.inicioMs) {
          agg.inicioMs = ms;
          agg.inicioIso = actividadIso;
        }
        const finIso = t.hora_fin_facturacion ?? t.hora_llamado ?? actividadIso;
        const msFin = parseDigiturnoTimestamp(finIso).getTime();
        if (agg.finMs == null || msFin > agg.finMs) {
          agg.finMs = msFin;
          agg.finIso = finIso;
        }
      }

      if (esLlamadoTurno(t)) agg.llamados += Math.max(1, t.llamados_turno);
      if (esFacturado(t)) agg.facturados += 1;
      if (String(t.estado).toUpperCase() === "NO_PRESENTADO") agg.noPresentados += 1;
      if (t.duracion_atencion_seg != null) {
        agg.atencionSecs.push(t.duracion_atencion_seg);
        agg.productivoSeg += t.duracion_atencion_seg;
      }
    }
  }

  const sorted = [...map.values()].sort((a, b) => {
    const day = compareDayKey(b.parts.dayKey, a.parts.dayKey);
    if (day !== 0) return day;
    const name = a.nombre.localeCompare(b.nombre, "es");
    if (name !== 0) return name;
    const hi = (a.inicioIso ? horaHms(a.inicioIso) : "").localeCompare(b.inicioIso ? horaHms(b.inicioIso) : "");
    return hi;
  });

  return sorted.map((agg) => {
    const pacBase = agg.llamados > 0 ? agg.llamados : agg.facturados + agg.noPresentados;
    const efectividad = pacBase > 0 ? Math.round((agg.facturados / pacBase) * 1000) / 10 : 0;
    const prom = promedioSeg(agg.atencionSecs);
    return [
      agg.parts.fecha,
      agg.parts.anio,
      agg.parts.mes,
      agg.parts.dia,
      agg.nombre,
      `@${agg.username}`,
      agg.sede,
      agg.sala,
      agg.ventanilla,
      horaHms(agg.inicioIso),
      horaHms(agg.finIso),
      agg.llamados,
      agg.facturados,
      agg.noPresentados,
      efectividad,
      prom != null ? formatDurationMinutesSeconds(prom) : "",
      agg.productivoSeg > 0 ? formatDurationMinutesSeconds(agg.productivoSeg) : "",
    ];
  });
}

// —— Hoja 3: Detalle por turnos ——

function buildTurnosRows(facturadores: ProduccionFacturacionFacturadorRow[]): CellValue[][] {
  const items: { parts: BogotaFechaHoraParts; sortMs: number; row: CellValue[] }[] = [];

  for (const f of facturadores) {
    for (const t of f.turnos_detalle) {
      const parts = refPartsTurno(t);
      if (!parts) continue;
      const sortIso = t.hora_llamado ?? t.hora_recepcion ?? t.hora_fin_facturacion;
      const sortMs = sortIso ? parseDigiturnoTimestamp(sortIso).getTime() : 0;
      const espera = secBetween(t.hora_llamado, t.hora_recepcion);
      items.push({
        parts,
        sortMs,
        row: [
          parts.fecha,
          parts.anio,
          parts.mes,
          parts.dia,
          t.ficha,
          "",
          t.letra,
          t.paciente_nombre?.trim() || "Sin nombre",
          t.cedula,
          f.nombre_completo,
          `@${f.username}`,
          t.sede,
          t.sala,
          t.ventanilla ?? "",
          horaHms(t.hora_recepcion),
          horaHms(t.hora_llamado),
          horaHms(t.hora_fin_facturacion),
          espera != null ? formatDurationMinutesSeconds(espera) : "",
          t.duracion_atencion_seg != null ? formatDurationMinutesSeconds(t.duracion_atencion_seg) : "",
          estadoFinalLabel(t.estado),
        ],
      });
    }
  }

  items.sort((a, b) => {
    const day = compareDayKey(b.parts.dayKey, a.parts.dayKey);
    if (day !== 0) return day;
    return b.sortMs - a.sortMs;
  });

  return items.map((x) => x.row);
}

// —— Hoja 4: Pausas y desconexiones ——

function buildPausasRows(facturadores: ProduccionFacturacionFacturadorRow[]): CellValue[][] {
  const items: { parts: BogotaFechaHoraParts; sortMs: number; row: CellValue[] }[] = [];

  for (const f of facturadores) {
    for (const d of f.desconexiones_detalle ?? []) {
      const parts = bogotaFechaHoraPartsFromIso(d.hora_inicio);
      if (!parts) continue;
      const sortMs = d.hora_inicio ? parseDigiturnoTimestamp(d.hora_inicio).getTime() : 0;
      const horaFin =
        d.en_curso || !d.hora_fin ? "En curso" : horaHms(d.hora_fin);
      const dur =
        d.duracion_texto ??
        (d.duracion_seg != null ? formatDurationMinutesSeconds(d.duracion_seg) : "");
      const fechaCel =
        d.fecha ??
        parts.fecha ??
        (d.fecha_iso ? d.fecha_iso.split("-").reverse().join("/") : "");
      items.push({
        parts,
        sortMs,
        row: [
          fechaCel,
          d.fecha_iso ? d.fecha_iso.slice(0, 4) : parts.anio,
          d.fecha_iso ? d.fecha_iso.slice(5, 7) : parts.mes,
          d.fecha_iso ? d.fecha_iso.slice(8, 10) : parts.dia,
          f.nombre_completo,
          `@${f.username}`,
          d.sede,
          "",
          d.ventanilla,
          d.motivo ?? "",
          horaHms(d.hora_inicio),
          horaFin,
          dur,
        ],
      });
    }
  }

  items.sort((a, b) => {
    const day = compareDayKey(b.parts.dayKey, a.parts.dayKey);
    if (day !== 0) return day;
    return b.sortMs - a.sortMs;
  });

  return items.map((x) => x.row);
}

function buildWorkbook(facturadores: ProduccionFacturacionFacturadorRow[], filtros: ProduccionExcelFiltros): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const resumenHeaders = [
    "Fecha",
    "Año",
    "Mes",
    "Día",
    "Facturador",
    "Usuario",
    "Sede(s) / Ventanilla(s) del día",
    "Hora inicio / primer llamado",
    "Hora fin / último cierre",
    "Total llamados",
    "Rellamados",
    "Pacientes facturados",
    "No presentados",
    "Efectividad (%)",
    "Prom. atención",
    "Desconexiones",
    "Tiempo desconectado",
    "Tiempo productivo",
  ];
  const { rows: resumenRows, totalRow } = buildResumenDiarioRows(facturadores);
  const wsResumen = buildSheet(
    "PRODUCCIÓN FACTURACIÓN — RESUMEN DIARIO POR FACTURADOR",
    filtros,
    resumenHeaders,
    resumenRows,
    [1, 2, 3, 9, 10, 11, 12, 13, 15],
    totalRow,
  );

  const ubicHeaders = [
    "Fecha",
    "Año",
    "Mes",
    "Día",
    "Facturador",
    "Usuario",
    "Sede",
    "Sala / Piso",
    "Ventanilla",
    "Hora inicio actividad",
    "Hora fin actividad",
    "Total llamados",
    "Pacientes facturados",
    "No presentados",
    "Efectividad (%)",
    "Prom. atención",
    "Tiempo productivo",
  ];
  const ubicRows = buildUbicacionDiariaRows(facturadores);
  const wsUbic = buildSheet(
    "PRODUCCIÓN FACTURACIÓN — ACTIVIDAD POR UBICACIÓN",
    filtros,
    ubicHeaders,
    ubicRows,
    [1, 2, 3, 11, 12, 13, 14],
  );

  const turnoHeaders = [
    "Fecha",
    "Año",
    "Mes",
    "Día",
    "Ficha / Turno",
    "Prioridad",
    "EPS / Letra",
    "Paciente",
    "Cédula",
    "Facturador",
    "Usuario",
    "Sede",
    "Sala / Piso",
    "Ventanilla",
    "Hora emisión",
    "Hora llamado",
    "Hora fin / cierre",
    "Tiempo espera",
    "Duración atención",
    "Estado final",
  ];
  const turnoRows = buildTurnosRows(facturadores);
  const wsTurnos = buildSheet(
    "PRODUCCIÓN FACTURACIÓN — DETALLE POR TURNOS",
    filtros,
    turnoHeaders,
    turnoRows,
    [1, 2, 3],
  );

  const pausaHeaders = [
    "Fecha",
    "Año",
    "Mes",
    "Día",
    "Facturador",
    "Usuario",
    "Sede",
    "Sala / Piso",
    "Ventanilla",
    "Motivo pausa",
    "Hora inicio pausa",
    "Hora fin / reconexión",
    "Duración desconexión",
  ];
  const pausaRows = buildPausasRows(facturadores);
  const wsPausas = buildSheet(
    "PRODUCCIÓN FACTURACIÓN — PAUSAS Y DESCONEXIONES",
    filtros,
    pausaHeaders,
    pausaRows,
    [1, 2, 3],
  );

  XLSX.utils.book_append_sheet(wb, wsResumen, "Resumen por facturador");
  XLSX.utils.book_append_sheet(wb, wsUbic, "Actividad por ubicación");
  XLSX.utils.book_append_sheet(wb, wsTurnos, "Detalle por turnos");
  XLSX.utils.book_append_sheet(wb, wsPausas, "Pausas y desconexiones");

  return wb;
}

function nombreArchivo(filtros: ProduccionExcelFiltros, sufijo?: string): string {
  const base = `produccion_facturacion_${filtros.fechaInicio}_a_${filtros.fechaFin}`;
  return sufijo ? `${base}_${sufijo}.xlsx` : `${base}.xlsx`;
}

export function downloadProduccionFacturacionConsolidadoExcel(
  data: ProduccionFacturacionResponse & { facturadores?: ProduccionFacturacionFacturadorRow[] },
  filtros: ProduccionExcelFiltros,
) {
  const facturadores = data.facturadores;
  const wb = buildWorkbook(facturadores, filtros);
  XLSX.writeFile(wb, nombreArchivo(filtros));
}

export function downloadProduccionFacturadorIndividualExcel(
  row: ProduccionFacturacionFacturadorRow,
  filtros: ProduccionExcelFiltros,
) {
  const wb = buildWorkbook([row], filtros);
  const safeUser = row.username.replace(/[^\w-]+/g, "_");
  XLSX.writeFile(wb, nombreArchivo(filtros, safeUser));
}