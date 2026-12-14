import { useEffect, useMemo, useState } from "react";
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
import { FileSpreadsheet, X } from "lucide-react";

import { formatDigiturnoDateTimeSecondsBogota } from "../../../lib/dateBogota";
import { formatDurationHoursMin, formatDurationMinutesSeconds } from "../../../lib/formatDuration";
import {
  downloadProduccionFacturadorIndividualExcel,
  type ProduccionExcelFiltros,
} from "../../../lib/produccionFacturacionExcel";
import { buildVisiblePages } from "../../../lib/pagination";
import type { ProduccionFacturacionFacturadorRow } from "../../../types";

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const PAGE_SIZE = 10;

export function ProduccionFacturadorDetalleModal({
  open,
  row,
  excelFiltros,
  onClose,
}: {
  open: boolean;
  row: ProduccionFacturacionFacturadorRow | null;
  excelFiltros: ProduccionExcelFiltros;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (open) setPage(1);
  }, [open, row?.usuario_id]);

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
  const totalPages = Math.max(1, Math.ceil(turnos.length / PAGE_SIZE));
  const slice = turnos.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const visiblePages = useMemo(() => buildVisiblePages(page, totalPages), [page, totalPages]);

  const chartData = useMemo(() => {
    if (!row) return null;
    const labels = row.distribucion_horaria.map((h) => h.hora);
    return {
      labels,
      datasets: [
        {
          label: "Llamados",
          data: row.distribucion_horaria.map((h) => h.llamados),
          backgroundColor: "rgba(225, 29, 72, 0.75)",
        },
        {
          label: "Facturados",
          data: row.distribucion_horaria.map((h) => h.facturados),
          backgroundColor: "rgba(16, 185, 129, 0.75)",
        },
      ],
    };
  }, [row]);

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
            <h2 className="text-lg font-semibold text-slate-900">Detalle del facturador</h2>
            <p className="mt-0.5 text-base font-semibold text-slate-800">
              {row.nombre_completo}{" "}
              <span className="text-sm font-medium text-slate-500">@{row.username}</span>
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Total llamados" value={String(row.total_llamados)} sub={`${row.rellamados} rellamados`} />
            <Metric label="Facturados" value={String(row.facturados)} sub={`${row.tasa_efectividad_pct}% efectividad`} />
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

          {(row.ubicaciones?.length ?? 0) > 0 && (
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-semibold text-slate-800">
                Actividad por Sede y Ventanilla en el período
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-left text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-1 pr-2">Sede</th>
                      <th className="py-1 pr-2">Sala / Piso</th>
                      <th className="py-1 pr-2">Ventanilla</th>
                      <th className="py-1 pr-2">Llamados</th>
                      <th className="py-1 pr-2">Facturados</th>
                      <th className="py-1 pr-2">No pres.</th>
                      <th className="py-1">Tiempo productivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {row.ubicaciones!.map((u, i) => (
                      <tr key={`${u.sede_id}-${u.sala_id}-${u.ventanilla_id}-${i}`}>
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
            </div>
          )}

          {(row.desconexiones_detalle?.length ?? 0) > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
              <h3 className="text-sm font-semibold text-amber-950">
                Registro de desconexiones / pausas (Hora Colombia)
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-left text-xs uppercase text-amber-900/70">
                    <tr>
                      <th className="py-1 pr-2">Motivo</th>
                      <th className="py-1 pr-2">Ventanilla</th>
                      <th className="py-1 pr-2">Inicio</th>
                      <th className="py-1 pr-2">Fin</th>
                      <th className="py-1">Duración</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100/80 text-slate-800">
                    {row.desconexiones_detalle.map((d) => (
                      <tr key={d.id}>
                        <td className="py-1.5 pr-2">{d.motivo ?? "—"}</td>
                        <td className="py-1.5 pr-2">{d.ventanilla}</td>
                        <td className="py-1.5 pr-2 tabular-nums whitespace-nowrap">
                          {d.hora_inicio ? formatDigiturnoDateTimeSecondsBogota(d.hora_inicio) : "—"}
                        </td>
                        <td className="py-1.5 pr-2 tabular-nums whitespace-nowrap">
                          {d.en_curso
                            ? "En curso"
                            : d.hora_fin
                              ? formatDigiturnoDateTimeSecondsBogota(d.hora_fin)
                              : "—"}
                        </td>
                        <td className="py-1.5">{d.duracion_texto ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {chartData && (
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-semibold text-slate-800">Actividad por hora (Colombia)</h3>
              <div className="mt-3 h-56">
                <Bar
                  data={chartData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { position: "bottom" } },
                    scales: { x: { ticks: { maxTicksLimit: 12 } } },
                  }}
                />
              </div>
            </div>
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
                {slice.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                      Sin turnos en el período
                    </td>
                  </tr>
                ) : (
                  slice.map((t) => (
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
          </div>

          {totalPages > 1 && (
            <nav className="flex flex-wrap justify-end gap-1" aria-label="Paginación turnos">
              {visiblePages.map((p, i) =>
                p === "ellipsis" ? (
                  <span key={`e-${i}`} className="px-2 text-slate-400">
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    className={`min-w-[2rem] rounded-lg px-2 py-1 text-sm font-semibold ${
                      p === page ? "bg-rose-600 text-white" : "border border-slate-200 text-slate-700"
                    }`}
                  >
                    {p}
                  </button>
                ),
              )}
            </nav>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 px-5 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={() => downloadProduccionFacturadorIndividualExcel(row, excelFiltros)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Descargar Excel de {row.nombre_completo.split(" ")[0]} (.xlsx)
          </button>
        </div>
      </div>
    </div>,
    document.body,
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