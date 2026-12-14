import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { FileSpreadsheet, RefreshCw, UserCheck } from "lucide-react";
import toast from "react-hot-toast";

import { api } from "../../../lib/api";
import { getFechaHoyColombia } from "../../../lib/dateBogota";
import { formatDurationHoursMin, formatDurationMinutesSeconds } from "../../../lib/formatDuration";
import {
  downloadProduccionFacturacionConsolidadoExcel,
  downloadProduccionFacturadorIndividualExcel,
  type ProduccionExcelFiltros,
} from "../../../lib/produccionFacturacionExcel";
import type {
  ProduccionFacturacionFacturadorRow,
  ProduccionFacturacionResponse,
  ProduccionFacturacionUbicacionRow,
  Sede,
  Sala,
} from "../../../types";
import { AdminLoader } from "../AdminLoader";
import { CustomSelect } from "../../ui/CustomSelect";
import { ProduccionFacturadorDetalleModal } from "./ProduccionFacturadorDetalleModal";

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const TABLE_PAGE = 10;

const labelInput =
  "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100";

export function ProduccionFacturacionView({ token, sedes, salas }: { token: string; sedes: Sede[]; salas: Sala[] }) {
  const [fechaInicio, setFechaInicio] = useState(getFechaHoyColombia);
  const [fechaFin, setFechaFin] = useState(getFechaHoyColombia);
  const [sedeId, setSedeId] = useState<number | "">("");
  const [salaId, setSalaId] = useState<number | "">("");
  const [facturadorId, setFacturadorId] = useState<number | "">("");
  const [data, setData] = useState<ProduccionFacturacionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [modalRow, setModalRow] = useState<ProduccionFacturacionFacturadorRow | null>(null);

  const salasFiltradas = useMemo(
    () => (sedeId === "" ? salas : salas.filter((s) => s.sede_id === sedeId)),
    [salas, sedeId],
  );

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.digiturno.produccionFacturacion(token, {
        fechaInicio,
        fechaFin,
        sedeId: sedeId === "" ? undefined : sedeId,
        salaId: salaId === "" ? undefined : salaId,
      });
      setData(res);
      setPage(1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al cargar producción de facturación");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [token, fechaInicio, fechaFin, sedeId, salaId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const facturadorOptions = useMemo(() => {
    const base = data?.facturadores ?? [];
    return [
      { value: "", label: "Todos los facturadores" },
      ...base.map((f) => ({
        value: f.usuario_id,
        label: `${f.nombre_completo} (@${f.username})`,
      })),
    ];
  }, [data]);

  const excelFiltros = useMemo((): ProduccionExcelFiltros => {
    const sedeLabel =
      sedeId === ""
        ? "Todas"
        : sedes.find((s) => s.id === sedeId)?.nombre ?? `Sede #${sedeId}`;
    const salaLabel =
      salaId === ""
        ? "Todas"
        : salas.find((s) => s.id === salaId)?.nombre ?? `Sala #${salaId}`;
    return { fechaInicio, fechaFin, sedeLabel, salaLabel };
  }, [fechaInicio, fechaFin, sedeId, salaId, sedes, salas]);

  const facturadoresAll = data?.facturadores ?? [];
  const facturadores = useMemo(
    () =>
      facturadorId === ""
        ? facturadoresAll
        : facturadoresAll.filter((f) => f.usuario_id === facturadorId),
    [facturadoresAll, facturadorId],
  );

  useEffect(() => {
    setPage(1);
  }, [fechaInicio, fechaFin, sedeId, salaId, facturadorId]);

  const totalPages = Math.max(1, Math.ceil(facturadores.length / TABLE_PAGE));
  const safePage = Math.min(page, totalPages);
  const tableRows = facturadores.slice((safePage - 1) * TABLE_PAGE, safePage * TABLE_PAGE);
  const tableRangeStart = facturadores.length === 0 ? 0 : (safePage - 1) * TABLE_PAGE + 1;
  const tableRangeEnd = Math.min(safePage * TABLE_PAGE, facturadores.length);

  const facturadoresGrafico = facturadores;
  const volumenChartWidth = Math.max(520, facturadoresGrafico.length * 92);
  const tiempoChartRows = useMemo(
    () =>
      facturadoresGrafico.filter(
        (f) => f.tiempo_total_productivo_seg > 0 || f.tiempo_total_desconexion_seg > 0,
      ),
    [facturadoresGrafico],
  );
  const tiempoChartHeight = Math.max(250, tiempoChartRows.length * 46);

  const kpis = useMemo(() => {
    if (!data) return null;
    if (facturadorId === "") return data.kpis;
    const activos = facturadores.filter(
      (f) => f.pacientes_llamados > 0 || f.facturados > 0 || f.no_presentados > 0,
    ).length;
    const atencion: number[] = [];
    facturadores.forEach((f) => {
      if (f.tiempo_promedio_atencion_seg != null && f.pacientes_llamados > 0) {
        for (let i = 0; i < f.pacientes_llamados; i += 1) atencion.push(f.tiempo_promedio_atencion_seg);
      }
    });
    const prom =
      atencion.length > 0 ? Math.round(atencion.reduce((a, b) => a + b, 0) / atencion.length) : null;
    const ritmoVals = facturadores.filter((f) => f.facturados > 0).map((f) => f.ritmo_pacientes_hora);
    return {
      total_facturadores: facturadores.length,
      facturadores_activos: activos,
      total_llamados_global: facturadores.reduce((s, f) => s + f.total_llamados, 0),
      total_rellamados_global: facturadores.reduce((s, f) => s + f.rellamados, 0),
      total_facturados_global: facturadores.reduce((s, f) => s + f.facturados, 0),
      total_no_presentados_global: facturadores.reduce((s, f) => s + f.no_presentados, 0),
      promedio_atencion_global_seg: prom,
      ritmo_promedio_global:
        ritmoVals.length > 0
          ? Math.round((ritmoVals.reduce((a, b) => a + b, 0) / ritmoVals.length) * 100) / 100
          : 0,
      total_desconexiones_global: facturadores.reduce((s, f) => s + f.cantidad_desconexiones, 0),
      tiempo_total_desconexion_global_seg: facturadores.reduce(
        (s, f) => s + f.tiempo_total_desconexion_seg,
        0,
      ),
    };
  }, [data, facturadorId, facturadores]);
  const efectividadGlobal =
    kpis && kpis.total_llamados_global > 0
      ? Math.round((kpis.total_facturados_global / kpis.total_llamados_global) * 1000) / 10
      : 0;

  const volumenChart = useMemo(() => {
    if (!facturadoresGrafico.length) return null;
    const labels = facturadoresGrafico.map((f) => f.username);
    return {
      labels,
      datasets: [
        { label: "Total llamados", data: facturadoresGrafico.map((f) => f.total_llamados), backgroundColor: "#E11D48" },
        { label: "Pacientes facturados", data: facturadoresGrafico.map((f) => f.facturados), backgroundColor: "#10B981" },
        {
          label: "No presentados",
          data: facturadoresGrafico.map((f) => f.no_presentados),
          backgroundColor: "#94A3B8",
        },
      ],
    };
  }, [facturadoresGrafico]);

  const tiempoChart = useMemo(() => {
    if (!tiempoChartRows.length) return null;
    return {
      labels: tiempoChartRows.map((f) => f.username),
      datasets: [
        {
          label: "Tiempo productivo en ventanilla (min)",
          data: tiempoChartRows.map((f) => Math.round((f.tiempo_total_productivo_seg / 60) * 10) / 10),
          backgroundColor: "#10B981",
          barThickness: 14,
          maxBarThickness: 18,
        },
        {
          label: "Tiempo desconectado / pausas (min)",
          data: tiempoChartRows.map((f) => Math.round((f.tiempo_total_desconexion_seg / 60) * 10) / 10),
          backgroundColor: "#F59E0B",
          barThickness: 14,
          maxBarThickness: 18,
        },
      ],
    };
  }, [tiempoChartRows]);

  if (loading && !data) {
    return <AdminLoader mensaje="Cargando producción de facturación..." />;
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <UserCheck className="h-7 w-7 text-rose-600" aria-hidden />
          <h2 className="text-2xl font-semibold text-slate-800">Producción Facturación</h2>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          Productividad diaria de usuarios con rol facturación.{" "}
          <span className="font-medium text-slate-600">Hora oficial Colombia (UTC-5 · America/Bogota)</span>
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-6">
          <label className="text-sm font-medium text-slate-600">
            Fecha inicio
            <input type="date" className={labelInput} value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} />
          </label>
          <label className="text-sm font-medium text-slate-600">
            Fecha fin
            <input type="date" className={labelInput} value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} />
          </label>
          <div className="text-sm font-medium text-slate-600">
            Sede
            <CustomSelect
              className="mt-1"
              value={sedeId}
              placeholder="Todas las sedes"
              options={[{ value: "", label: "Todas las sedes" }, ...sedes.map((s) => ({ value: s.id, label: s.nombre }))]}
              onChange={(v) => {
                setSedeId(v === "" ? "" : Number(v));
                setSalaId("");
              }}
            />
          </div>
          <div className="text-sm font-medium text-slate-600">
            Sala / Piso
            <CustomSelect
              className="mt-1"
              value={salaId}
              placeholder="Todas las salas"
              disabled={salasFiltradas.length === 0}
              options={[
                { value: "", label: "Todas las salas" },
                ...salasFiltradas.map((s) => ({ value: s.id, label: s.nombre })),
              ]}
              onChange={(v) => setSalaId(v === "" ? "" : Number(v))}
            />
          </div>
          <div className="text-sm font-medium text-slate-600 lg:col-span-2">
            Facturador
            <CustomSelect
              className="mt-1"
              value={facturadorId}
              searchable
              placeholder="Todos los facturadores"
              options={facturadorOptions}
              onChange={(v) => setFacturadorId(v === "" ? "" : Number(v))}
            />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void cargar()}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Actualizar
          </button>
          <button
            type="button"
            disabled={!data || loading}
            onClick={() => {
              if (!data) return;
              const exportPayload = {
                ...data,
                facturadores,
              };
              downloadProduccionFacturacionConsolidadoExcel(exportPayload, excelFiltros);
              toast.success("Excel consolidado descargado");
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Exportar Consolidado Excel (.xlsx)
          </button>
        </div>
      </div>

      {kpis && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <KpiCard
            title="Facturadores con actividad"
            value={`${kpis.facturadores_activos} / ${kpis.total_facturadores}`}
            sub="Usuarios con rol facturación"
          />
          <KpiCard
            title="Total llamados realizados"
            value={kpis.total_llamados_global.toLocaleString("es-CO")}
            sub={`Incluye ${kpis.total_rellamados_global.toLocaleString("es-CO")} rellamados`}
          />
          <KpiCard
            title="Pacientes facturados"
            value={kpis.total_facturados_global.toLocaleString("es-CO")}
            sub={`Efectividad global: ${efectividadGlobal}%`}
          />
          <KpiCard
            title="No presentados"
            value={kpis.total_no_presentados_global.toLocaleString("es-CO")}
            sub="Ausentes en ventanilla"
          />
          <KpiCard
            title="Prom. atención ventanilla"
            value={
              kpis.promedio_atencion_global_seg != null
                ? formatDurationMinutesSeconds(kpis.promedio_atencion_global_seg)
                : "—"
            }
            sub={`Ritmo: ${kpis.ritmo_promedio_global} pac/hora`}
          />
          <KpiCard
            title="Tiempo desconectado"
            value={formatDurationHoursMin(kpis.tiempo_total_desconexion_global_seg) ?? "0 seg"}
            sub={`${kpis.total_desconexiones_global.toLocaleString("es-CO")} pausas / almuerzos`}
          />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-800">Volumen de gestión por facturador</h3>
            {facturadoresGrafico.length > 8 && (
              <p className="text-[10px] font-medium text-slate-500">
                Desliza horizontalmente para ver los {facturadoresGrafico.length} facturadores →
              </p>
            )}
          </div>
          {volumenChart ? (
            <div className="mt-3 w-full overflow-x-auto pb-2">
              <div style={{ width: volumenChartWidth, height: 270 }}>
                <Bar
                  data={volumenChart}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { position: "top" } },
                  }}
                />
              </div>
            </div>
          ) : (
            <p className="py-12 text-center text-sm text-slate-500">Sin datos para graficar</p>
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-800">
            Tiempo productivo vs desconectado por facturador (min)
          </h3>
          {tiempoChart ? (
            <div className="mt-3 max-h-[290px] overflow-y-auto pr-1">
              <div style={{ height: tiempoChartHeight, width: "100%" }}>
                <Bar
                  data={tiempoChart}
                  options={{
                    indexAxis: "y",
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                      legend: { position: "top" },
                      tooltip: {
                        callbacks: {
                          afterBody: (items) => {
                            const label = items[0]?.label;
                            const f = label ? conDatosRow(facturadoresGrafico, label) : undefined;
                            if (!f) return [];
                            return [
                              f.tiempo_promedio_atencion_texto
                                ? `Prom. atención: ${f.tiempo_promedio_atencion_texto}`
                                : "",
                              `Ritmo: ${f.ritmo_pacientes_hora} pac/hora`,
                            ].filter(Boolean);
                          },
                        },
                      },
                    },
                    scales: { x: { stacked: true }, y: { stacked: true } },
                  }}
                />
              </div>
            </div>
          ) : (
            <p className="py-12 text-center text-sm text-slate-500">Sin datos para graficar</p>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-3">Facturador</th>
              <th className="px-3 py-3">Sede / Ventanilla</th>
              <th className="px-3 py-3">Total llamados</th>
              <th className="px-3 py-3">Facturados</th>
              <th className="px-3 py-3">No presentados</th>
              <th className="px-3 py-3">Efectividad</th>
              <th className="px-3 py-3">Prom. atención</th>
              <th className="px-3 py-3">Desconexiones</th>
              <th className="px-3 py-3">Tiempo desconectado</th>
              <th className="px-3 py-3">Tiempo productivo</th>
              <th className="px-3 py-3">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && facturadores.length === 0 ? (
              <tr>
                <td colSpan={11} className="p-0">
                  <AdminLoader variant="compact" mensaje="Cargando..." subtitulo="" />
                </td>
              </tr>
            ) : tableRows.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                  Sin facturadores en el rango
                </td>
              </tr>
            ) : (
              tableRows.map((f) => {
                const activo = f.pacientes_llamados > 0 || f.facturados > 0 || f.no_presentados > 0;
                return (
                  <tr key={f.usuario_id} className="align-top text-slate-700">
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => setModalRow(f)}
                        className="text-left font-semibold text-slate-800 hover:text-rose-600 hover:underline"
                      >
                        {f.nombre_completo}
                      </button>
                      <div className="text-xs text-slate-500">@{f.username}</div>
                      <span
                        className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          activo ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {activo ? "Activo" : "Sin actividad"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <SedeVentanillaCell row={f} />
                    </td>
                    <td className="px-3 py-3 font-semibold tabular-nums">
                      {f.total_llamados}
                      {f.rellamados > 0 && (
                        <span className="ml-1 text-xs font-normal text-slate-500">(+{f.rellamados} rell.)</span>
                      )}
                    </td>
                    <td className="px-3 py-3 tabular-nums">{f.facturados}</td>
                    <td className="px-3 py-3 tabular-nums">{f.no_presentados}</td>
                    <td className="px-3 py-3 tabular-nums">{f.tasa_efectividad_pct}%</td>
                    <td className="px-3 py-3 whitespace-nowrap">{f.tiempo_promedio_atencion_texto ?? "—"}</td>
                    <td className="px-3 py-3 tabular-nums">{f.cantidad_desconexiones}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-amber-800">
                      {f.tiempo_total_desconexion_texto}
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <div className="font-medium">{f.tiempo_total_productivo_texto}</div>
                      <div className="mt-0.5 text-slate-500 tabular-nums">
                        {f.primer_llamado ?? "—"} → {f.ultimo_llamado ?? "—"}
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setModalRow(f)}
                        className="text-xs font-semibold text-rose-600 hover:underline"
                      >
                        Ver detalle
                      </button>
                      <span className="mx-1 text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => downloadProduccionFacturadorIndividualExcel(f, excelFiltros)}
                        className="text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        Excel
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {facturadores.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-1 py-3 text-xs text-slate-500">
          <p>
            Mostrando {tableRangeStart}–{tableRangeEnd} de {facturadores.length} facturadores
          </p>
          <nav className="flex items-center gap-2" aria-label="Paginación facturadores">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Anterior
            </button>
            <span className="min-w-[2.75rem] text-center text-xs font-semibold tabular-nums text-slate-700">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Siguiente
            </button>
          </nav>
        </div>
      )}

      <ProduccionFacturadorDetalleModal
        open={modalRow != null}
        row={modalRow}
        excelFiltros={excelFiltros}
        onClose={() => setModalRow(null)}
      />
    </div>
  );
}

function conDatosRow(facturadores: ProduccionFacturacionFacturadorRow[], username: string) {
  return facturadores.find((f) => f.username === username);
}

function ventanillaLabel(u: ProduccionFacturacionUbicacionRow): string {
  return u.ventanilla ?? (u.ventanilla_numero ? `Ventanilla ${u.ventanilla_numero}` : "—");
}

type UbicacionesPopoverCoords = {
  left: number;
  top?: number;
  bottom?: number;
  openUp: boolean;
};

const UBICACIONES_POPOVER_MIN_SPACE = 230;

function computeUbicacionesPopoverCoords(buttonEl: HTMLButtonElement): UbicacionesPopoverCoords {
  const rect = buttonEl.getBoundingClientRect();
  const panelWidth = Math.min(320, window.innerWidth - 16);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - panelWidth - 8));
  const spaceBelow = window.innerHeight - rect.bottom;
  const openUp = spaceBelow < UBICACIONES_POPOVER_MIN_SPACE;
  if (openUp) {
    return { left, bottom: window.innerHeight - rect.top + 6, openUp: true };
  }
  return { left, top: rect.bottom + 6, openUp: false };
}

function SedeVentanillaCell({ row }: { row: ProduccionFacturacionFacturadorRow }) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [coords, setCoords] = useState<UbicacionesPopoverCoords | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const ubicaciones = row.ubicaciones ?? [];
  const principal = row.ubicacion_principal ?? ubicaciones[0];

  const closePopover = useCallback(() => {
    setPopoverOpen(false);
    setCoords(null);
  }, []);

  const togglePopover = useCallback(() => {
    if (popoverOpen) {
      closePopover();
      return;
    }
    const el = buttonRef.current;
    if (!el || ubicaciones.length === 0) return;
    setCoords(computeUbicacionesPopoverCoords(el));
    setPopoverOpen(true);
  }, [closePopover, popoverOpen, ubicaciones.length]);

  const reposition = useCallback(() => {
    const el = buttonRef.current;
    if (!el || !popoverOpen) return;
    setCoords(computeUbicacionesPopoverCoords(el));
  }, [popoverOpen]);

  useEffect(() => {
    if (!popoverOpen) return;

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (buttonRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      closePopover();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePopover();
    };

    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && popoverRef.current?.contains(target)) return;
      closePopover();
    };

    window.addEventListener("resize", reposition);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);

    return () => {
      window.removeEventListener("resize", reposition);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [popoverOpen, closePopover, reposition]);

  if (!principal && ubicaciones.length === 0) {
    return (
      <div>
        <div className="text-slate-700">{row.sedes_operadas[0] || "—"}</div>
        <div className="mt-0.5 text-slate-500">{row.ventanillas_operadas[0] || "—"}</div>
      </div>
    );
  }

  const extras = ubicaciones.length > 1 ? ubicaciones.length - 1 : 0;

  const popoverPortal =
    popoverOpen && coords && ubicaciones.length > 0
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Ubicaciones en el período"
            className="fixed z-50 max-h-60 w-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-[11px] shadow-lg sm:w-80"
            style={{
              left: coords.left,
              ...(coords.openUp ? { bottom: coords.bottom } : { top: coords.top }),
            }}
          >
            <p className="mb-2 font-semibold text-slate-800">Ubicaciones en el período</p>
            <ul className="space-y-2">
              {ubicaciones.map((u, i) => (
                <li
                  key={`${u.sede_id}-${u.sala_id}-${u.ventanilla_id}-${i}`}
                  className="rounded-lg bg-slate-50 px-2 py-1.5"
                >
                  <p className="font-medium text-slate-800">{u.sede_nombre}</p>
                  <p className="text-slate-600">
                    {u.sala_nombre} · {ventanillaLabel(u)}
                  </p>
                  <p className="mt-0.5 tabular-nums text-slate-500">
                    {u.llamados} llam. · {u.facturados} fact. · {u.no_presentados} no pres.
                  </p>
                </li>
              ))}
            </ul>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <div className="max-w-[14rem]">
        <div className="font-medium text-slate-700">{principal?.sede_nombre || "—"}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-slate-500">
          <span>
            {principal?.sala_nombre || "—"} · {principal ? ventanillaLabel(principal) : "—"}
          </span>
          {extras > 0 && (
            <button
              ref={buttonRef}
              type="button"
              aria-expanded={popoverOpen}
              onClick={togglePopover}
              className="cursor-pointer rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              +{extras} ubicaciones
            </button>
          )}
        </div>
      </div>
      {popoverPortal}
    </>
  );
}

function KpiCard({ title, value, sub }: { title: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-600">{sub}</p>
    </div>
  );
}