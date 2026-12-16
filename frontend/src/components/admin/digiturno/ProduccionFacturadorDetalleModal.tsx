import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";
import { Bar } from "react-chartjs-2";
import { ChevronDown, ChevronUp, FileSpreadsheet, X } from "lucide-react";

import {
  BOGOTA_TZ,
  formatDigiturnoDateTimeSecondsBogota,
  parseDigiturnoTimestamp,
} from "../../../lib/dateBogota";
import { formatDurationHoursMin, formatDurationMinutesSeconds } from "../../../lib/formatDuration";
import {
  downloadProduccionFacturadorIndividualExcel,
  type ProduccionExcelFiltros,
} from "../../../lib/produccionFacturacionExcel";
import type { ProduccionFacturacionFacturadorRow, ProduccionFacturacionUbicacionRow } from "../../../types";
import {
  ProduccionTablaPaginationBar,
  slicePaginated,
} from "./ProduccionTablaPaginationBar";

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const PAGE_SIZE_SEDE_VENTANILLA = 5;
const PAGE_SIZE_DESCONEXIONES = 5;
const PAGE_SIZE_TURNOS_DETALLE = 10;

function formatPeriodoBadge(filtros: ProduccionExcelFiltros): string {
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  };
  if (filtros.fechaInicio === filtros.fechaFin) {
    return `Período: ${fmt(filtros.fechaInicio)}`;
  }
  return `Período: ${fmt(filtros.fechaInicio)} → ${fmt(filtros.fechaFin)}`;
}

function formatHoraColombiaConSegundos(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: BOGOTA_TZ,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(parseDigiturnoTimestamp(iso));
}

function formatFechaDisplay(fechaTexto?: string | null, fechaIso?: string | null): string {
  if (fechaTexto?.trim()) return fechaTexto.trim();
  if (fechaIso) {
    const [y, m, d] = fechaIso.split("-");
    return `${d}/${m}/${y}`;
  }
  return "—";
}

function ubicacionFechaLabel(u: ProduccionFacturacionUbicacionRow): string {
  return formatFechaDisplay(u.fecha, u.fecha_iso);
}

export function ProduccionFacturadorDetalleModal({
  open,
  row,
  excelFiltros,
  variant = "facturacion",
  onClose,
}: {
  open: boolean;
  row: ProduccionFacturacionFacturadorRow | null;
  excelFiltros: ProduccionExcelFiltros;
  variant?: "facturacion" | "autorizaciones";
  onClose: () => void;
}) {
  const esAutorizaciones = variant === "autorizaciones";
  const labelCerrados = esAutorizaciones ? "Autorizados" : "Facturados";
  const tituloModal = esAutorizaciones ? "Detalle del autorizador" : "Detalle del facturador";
  const [pageTurnosDetalle, setPageTurnosDetalle] = useState(1);
  const [ubicOpen, setUbicOpen] = useState(false);
  const [pageSedeVentanilla, setPageSedeVentanilla] = useState(1);
  const [pausasOpen, setPausasOpen] = useState(false);
  const [pageDesconexiones, setPageDesconexiones] = useState(1);
  const [horaOpen, setHoraOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPageTurnosDetalle(1);
    setPageSedeVentanilla(1);
    setPageDesconexiones(1);
    setUbicOpen(false);
    setPausasOpen(false);
    setHoraOpen(false);
  }, [open, row?.usuario_id, excelFiltros.fechaInicio, excelFiltros.fechaFin]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const turnos = row?.turnos_detalle ?? [];
  const ubicaciones = row?.ubicaciones ?? [];
  const pausas = row?.desconexiones_detalle ?? [];

  const turnosSlice = slicePaginated(turnos, pageTurnosDetalle, PAGE_SIZE_TURNOS_DETALLE);
  const ubicSlice = slicePaginated(ubicaciones, pageSedeVentanilla, PAGE_SIZE_SEDE_VENTANILLA);
  const pausasSlice = slicePaginated(pausas, pageDesconexiones, PAGE_SIZE_DESCONEXIONES);

  const chartData = useMemo(() => {
    if (!row) return null;
    const dist = row.distribucion_horaria;
    if (!dist.length) return null;
    const labels = dist.map((h) => h.etiqueta ?? h.hora);
    return {
      labels,
      datasets: [
        {
          label: "Llamados",
          data: dist.map((h) => h.llamados),
          backgroundColor: "rgba(225, 29, 72, 0.75)",
        },
        {
          label: labelCerrados,
          data: dist.map((h) => h.facturados),
          backgroundColor: "rgba(16, 185, 129, 0.75)",
        },
      ],
    };
  }, [row, labelCerrados]);

  if (!open || !row) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[min(92vh,880px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{tituloModal}</h2>
            <p className="mt-0.5 text-base font-semibold text-slate-800">
              {row.nombre_completo}{" "}
              <span className="text-sm font-medium text-slate-500">@{row.username}</span>
            </p>
            <p className="mt-2 inline-flex rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800">
              {formatPeriodoBadge(excelFiltros)}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Total llamados" value={String(row.total_llamados)} sub={`${row.rellamados} rellamados`} />
            <Metric label={labelCerrados} value={String(row.facturados)} sub={`${row.tasa_efectividad_pct}% efectividad`} />
            <Metric label="Prom. atención" value={row.tiempo_promedio_atencion_texto ?? "—"} sub={`Ritmo ${row.ritmo_pacientes_hora} pac/h`} />
            <Metric
              label="Jornada (COL)"
              value={`${row.primer_llamado ?? "—"} → ${row.ultimo_llamado ?? "—"}`}
              sub={
                row.duracion_jornada_seg != null
                  ? formatDurationMinutesSeconds(row.duracion_jornada_seg)
                  : "—"
              }
            />
          </div>

          {ubicaciones.length > 0 && (
            <DetalleAccordion
              title="Actividad por Sede y Ventanilla en el período"
              countLabel={`${ubicaciones.length} ${ubicaciones.length === 1 ? "registro" : "registros"}`}
              open={ubicOpen}
              onToggle={() => setUbicOpen((o) => !o)}
            >
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-left text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-1 pr-2">Fecha</th>
                      <th className="py-1 pr-2">Sede</th>
                      <th className="py-1 pr-2">Sala / Piso</th>
                      <th className="py-1 pr-2">Ventanilla</th>
                      <th className="py-1 pr-2">Llamados</th>
                      <th className="py-1 pr-2">{labelCerrados}</th>
                      <th className="py-1 pr-2">No pres.</th>
                      <th className="py-1">Tiempo productivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {ubicSlice.map((u, i) => (
                      <tr key={`${u.fecha_iso}-${u.sede_id}-${u.sala_id}-${u.ventanilla_id}-${i}`}>
                        <td className="py-1.5 pr-2 whitespace-nowrap">
                          <span className="font-medium">{ubicacionFechaLabel(u)}</span>
                          {u.hora_inicio_estancia && (
                            <span className="mt-0.5 block text-xs text-slate-500">
                              {u.hora_inicio_estancia}
                              {u.hora_fin_estancia ? ` – ${u.hora_fin_estancia}` : ""}
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 pr-2">{u.sede_nombre}</td>
                        <td className="py-1.5 pr-2">{u.sala_nombre}</td>
                        <td className="py-1.5 pr-2">{u.ventanilla ?? u.ventanilla_numero ?? "—"}</td>
                        <td className="py-1.5 pr-2 tabular-nums">{u.llamados}</td>
                        <td className="py-1.5 pr-2 tabular-nums">{u.facturados}</td>
                        <td className="py-1.5 pr-2 tabular-nums">{u.no_presentados}</td>
                        <td className="py-1.5 whitespace-nowrap">
                          {formatDurationHoursMin(u.tiempo_productivo_seg) ??
                            formatDurationMinutesSeconds(u.tiempo_productivo_seg)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ProduccionTablaPaginationBar
                total={ubicaciones.length}
                page={pageSedeVentanilla}
                pageSize={PAGE_SIZE_SEDE_VENTANILLA}
                onPageChange={setPageSedeVentanilla}
                ariaLabel="Paginación actividad sede y ventanilla"
                className="mt-0 border-t-0 pt-3"
              />
            </DetalleAccordion>
          )}

          {pausas.length > 0 && (
            <DetalleAccordion
              title="Registro de desconexiones / pausas (Hora Colombia)"
              countLabel={`${pausas.length} ${pausas.length === 1 ? "registro" : "registros"}`}
              open={pausasOpen}
              onToggle={() => setPausasOpen((o) => !o)}
              variant="amber"
            >
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-left text-xs uppercase text-amber-900/70">
                    <tr>
                      <th className="py-1 pr-2">Fecha</th>
                      <th className="py-1 pr-2">Motivo</th>
                      <th className="py-1 pr-2">Ventanilla</th>
                      <th className="py-1 pr-2">Inicio</th>
                      <th className="py-1 pr-2">Fin</th>
                      <th className="py-1">Duración</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100/80 text-slate-800">
                    {pausasSlice.map((d) => (
                      <tr key={d.id}>
                        <td className="py-1.5 pr-2 font-medium whitespace-nowrap">
                          {formatFechaDisplay(d.fecha, d.fecha_iso)}
                        </td>
                        <td className="py-1.5 pr-2">{d.motivo ?? "—"}</td>
                        <td className="py-1.5 pr-2">{d.ventanilla}</td>
                        <td className="py-1.5 pr-2 tabular-nums whitespace-nowrap">
                          {d.hora_inicio ? formatHoraColombiaConSegundos(d.hora_inicio) : "—"}
                        </td>
                        <td className="py-1.5 pr-2 tabular-nums whitespace-nowrap">
                          {d.en_curso
                            ? "En curso"
                            : d.hora_fin
                              ? formatHoraColombiaConSegundos(d.hora_fin)
                              : "—"}
                        </td>
                        <td className="py-1.5">{d.duracion_texto ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ProduccionTablaPaginationBar
                total={pausas.length}
                page={pageDesconexiones}
                pageSize={PAGE_SIZE_DESCONEXIONES}
                onPageChange={setPageDesconexiones}
                ariaLabel="Paginación pausas"
                className="mt-0 border-t-0 pt-3"
              />
            </DetalleAccordion>
          )}

          {chartData && (
            <DetalleAccordion
              title="Actividad por hora (Colombia)"
              countLabel="Gráfico"
              open={horaOpen}
              onToggle={() => setHoraOpen((o) => !o)}
            >
              <div className="h-56">
                <Bar
                  data={chartData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { position: "bottom" } },
                    scales: { x: { ticks: { maxTicksLimit: 18 } } },
                  }}
                />
              </div>
            </DetalleAccordion>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Ficha</th>
                  <th className="px-3 py-2">Paciente</th>
                  <th className="px-3 py-2">Hora llamado (COL)</th>
                  <th className="px-3 py-2">Duración</th>
                  <th className="px-3 py-2">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {turnosSlice.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                      Sin turnos en el período
                    </td>
                  </tr>
                ) : (
                  turnosSlice.map((t) => (
                    <tr key={t.turno_id}>
                      <td className="px-3 py-2 font-semibold text-rose-600">{t.ficha}</td>
                      <td className="px-3 py-2">{t.paciente_nombre?.trim() || "—"}</td>
                      <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                        {t.hora_llamado ? formatDigiturnoDateTimeSecondsBogota(t.hora_llamado) : "—"}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {t.duracion_atencion_seg != null
                          ? formatDurationMinutesSeconds(t.duracion_atencion_seg)
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-xs">{t.estado}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <ProduccionTablaPaginationBar
              total={turnos.length}
              page={pageTurnosDetalle}
              pageSize={PAGE_SIZE_TURNOS_DETALLE}
              onPageChange={setPageTurnosDetalle}
              ariaLabel="Paginación turnos gestionados"
              className="border-t border-slate-200 px-3 pb-1 pt-3"
            />
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 px-5 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700"
          >
            Cerrar
          </button>
          {!esAutorizaciones && (
            <button
              type="button"
              onClick={() => downloadProduccionFacturadorIndividualExcel(row, excelFiltros)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Descargar Excel de {row.nombre_completo.split(" ")[0]} (.xlsx)
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function DetalleAccordion({
  title,
  countLabel,
  open,
  onToggle,
  variant = "default",
  children,
}: {
  title: string;
  countLabel: string;
  open: boolean;
  onToggle: () => void;
  variant?: "default" | "amber";
  children: ReactNode;
}) {
  const border = variant === "amber" ? "border-amber-200 bg-amber-50/40" : "border-slate-200 bg-white";
  const titleClass = variant === "amber" ? "text-amber-950" : "text-slate-800";

  return (
    <div className={`rounded-xl border ${border} overflow-hidden`}>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50/80"
        aria-expanded={open}
      >
        <div className="min-w-0">
          <h3 className={`text-sm font-semibold ${titleClass}`}>{title}</h3>
          <span className="mt-0.5 inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
            {countLabel}
          </span>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-rose-600">
          {open ? (
            <>
              Ocultar <ChevronUp className="h-4 w-4" aria-hidden />
            </>
          ) : (
            <>
              Mostrar <ChevronDown className="h-4 w-4" aria-hidden />
            </>
          )}
        </span>
      </button>
      {open && <div className="border-t border-slate-100/80 px-4 pb-4 pt-3">{children}</div>}
    </div>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-bold text-slate-900">{value}</p>
      <p className="mt-0.5 text-xs text-slate-600">{sub}</p>
    </div>
  );
}