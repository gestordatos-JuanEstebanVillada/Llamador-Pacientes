import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CalendarDays, Monitor, PhoneCall, Stethoscope } from "lucide-react";

import { CustomSelect } from "../ui/CustomSelect";
import { AdminLoader } from "./AdminLoader";
import { DoctorSearchSelect } from "./DoctorSearchSelect";
import { ProduccionMedicosPanel } from "./ProduccionMedicosPanel";
import { SectionVisibilitySwitch } from "./SectionVisibilitySwitch";
import { api } from "../../lib/api";
import {
  formatFechaCorta,
  formatHourLabelBogota,
  formatLongDateFromIso,
  formatTimeBogota,
  todayIsoBogota,
} from "../../lib/dateBogota";
import type {
  DashboardSummary,
  DoctorDashboardDetail,
  HourlyCallPoint,
  Medico,
  Sala,
  Sede,
  TopDoctorPoint,
} from "../../types";

type ChartFilters = {
  fecha: string;
  sedeId: number | "";
  salaId: number | "";
};

function defaultChartFilters(): ChartFilters {
  return { fecha: todayIsoBogota(), sedeId: "", salaId: "" };
}

function chartFiltersToParams(filters: ChartFilters) {
  return {
    fecha: filters.fecha,
    sedeId: filters.sedeId === "" ? undefined : filters.sedeId,
    salaId: filters.salaId === "" ? undefined : filters.salaId,
  };
}

const ROSE = "#e11d48";
const DOCTOR_PAGE_SIZE = 15;

const selectClass =
  "mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-slate-800 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/30 outline-none";

function ChartFiltersBar({
  filters,
  onChange,
  sedes,
  salas,
}: {
  filters: ChartFilters;
  onChange: (next: ChartFilters) => void;
  sedes: Sede[];
  salas: Sala[];
}) {
  const salasForSede =
    filters.sedeId === "" ? [] : salas.filter((s) => s.sede_id === filters.sedeId && s.activo);

  return (
    <div className="mb-4 rounded-lg border border-gray-200 bg-slate-50/50 p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-medium text-slate-800">
          Fecha
          <input
            type="date"
            className={selectClass}
            value={filters.fecha}
            onChange={(e) => onChange({ ...filters, fecha: e.target.value })}
          />
        </label>
        <label className="text-xs font-medium text-slate-800">
          Sede
          <CustomSelect
            className="mt-1"
            value={filters.sedeId}
            placeholder="Todas"
            options={[
              { value: "", label: "Todas" },
              ...sedes.filter((s) => s.activo).map((s) => ({ value: s.id, label: s.nombre })),
            ]}
            onChange={(v) => {
              const sedeId = v === "" ? "" : Number(v);
              onChange({ ...filters, sedeId, salaId: "" });
            }}
          />
        </label>
        <label className="text-xs font-medium text-slate-800">
          Sala / Piso
          <CustomSelect
            className="mt-1"
            value={filters.salaId}
            disabled={filters.sedeId === ""}
            placeholder={filters.sedeId === "" ? "Seleccione una sede" : "Todas en esta sede"}
            options={[
              {
                value: "",
                label: filters.sedeId === "" ? "Seleccione una sede" : "Todas en esta sede",
              },
              ...salasForSede.map((s) => ({ value: s.id, label: s.nombre })),
            ]}
            onChange={(v) =>
              onChange({
                ...filters,
                salaId: v === "" ? "" : Number(v),
              })
            }
          />
        </label>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  subtitle,
  value,
  displayValue,
  icon,
}: {
  title: string;
  subtitle?: string;
  value: number;
  displayValue?: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-500">{title}</p>
          {subtitle ? <p className="mt-0.5 text-xs text-gray-400">{subtitle}</p> : null}
          <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-800">
            {displayValue ?? value}
          </p>
        </div>
        <div className="shrink-0 rounded-lg bg-rose-50 p-2.5 text-rose-600">{icon}</div>
      </div>
    </div>
  );
}

export function AdminDashboard({
  token,
  medicos,
  sedes,
  salas,
}: {
  token: string;
  medicos: Medico[];
  sedes: Sede[];
  salas: Sala[];
}) {
  const hoyColombia = todayIsoBogota();
  const [fechaInicio, setFechaInicio] = useState(hoyColombia);
  const [fechaFin, setFechaFin] = useState(hoyColombia);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [kpiLoading, setKpiLoading] = useState(true);
  const [kpiError, setKpiError] = useState<string | null>(null);

  const [filtersFlujo, setFiltersFlujo] = useState<ChartFilters>(defaultChartFilters);
  const [filtersTop, setFiltersTop] = useState<ChartFilters>(defaultChartFilters);
  const [flujoSeries, setFlujoSeries] = useState<HourlyCallPoint[]>([]);
  const [topMedicos, setTopMedicos] = useState<TopDoctorPoint[]>([]);
  const [flujoLoading, setFlujoLoading] = useState(true);
  const [topLoading, setTopLoading] = useState(true);
  const [flujoError, setFlujoError] = useState<string | null>(null);
  const [topError, setTopError] = useState<string | null>(null);

  const [selectedMedicoId, setSelectedMedicoId] = useState<number | "">("");
  const [activityDate, setActivityDate] = useState(todayIsoBogota);
  const [doctorPage, setDoctorPage] = useState(1);
  const [doctorDetail, setDoctorDetail] = useState<DoctorDashboardDetail | null>(null);
  const [doctorLoading, setDoctorLoading] = useState(false);
  const [mostrarActividadMedico, setMostrarActividadMedico] = useState(false);

  const loadKpis = useCallback(async () => {
    setKpiLoading(true);
    setKpiError(null);
    try {
      const data = await api.getDashboardSummary(token, {
        fechaInicio,
        fechaFin,
      });
      setSummary(data);
    } catch (e) {
      setKpiError(e instanceof Error ? e.message : "Error cargando KPIs");
    } finally {
      setKpiLoading(false);
    }
  }, [token, fechaInicio, fechaFin]);

  useEffect(() => {
    void loadKpis();
  }, [loadKpis]);

  const setFechaInicioSafe = (next: string) => {
    const capped = next > hoyColombia ? hoyColombia : next;
    setFechaInicio(capped);
    if (capped > fechaFin) setFechaFin(capped);
  };

  const setFechaFinSafe = (next: string) => {
    const capped = next > hoyColombia ? hoyColombia : next;
    setFechaFin(capped);
    if (capped < fechaInicio) setFechaInicio(capped);
  };

  const resetFiltroHoy = () => {
    setFechaInicio(hoyColombia);
    setFechaFin(hoyColombia);
  };

  const filtroEsHoy = fechaInicio === hoyColombia && fechaFin === hoyColombia;
  const filtroUnSoloDia = fechaInicio === fechaFin;
  const filtroUnDiaAnterior = filtroUnSoloDia && fechaInicio !== hoyColombia;

  const kpiCard1 = useMemo(() => {
    const hoyFmt = formatFechaCorta(hoyColombia);
    if (filtroEsHoy) {
      return { title: "Llamadas hoy", subtitle: hoyFmt };
    }
    if (filtroUnDiaAnterior) {
      return {
        title: `Llamadas (${formatFechaCorta(fechaInicio)})`,
        subtitle: "Día seleccionado",
      };
    }
    return {
      title: "Llamadas en el rango",
      subtitle: `${formatFechaCorta(fechaInicio)} → ${formatFechaCorta(fechaFin)}`,
    };
  }, [fechaFin, fechaInicio, filtroEsHoy, filtroUnDiaAnterior, hoyColombia]);

  const kpiCard2 = useMemo(() => {
    const hoyFmt = formatFechaCorta(hoyColombia);
    if (filtroEsHoy) {
      return {
        title: "Llamadas semana",
        subtitle: `Semana actual al ${hoyFmt}`,
        displayValue: undefined as string | undefined,
      };
    }
    if (filtroUnDiaAnterior) {
      return {
        title: `Llamadas semana (al ${formatFechaCorta(fechaFin)})`,
        subtitle: "Acumulado semanal al corte",
        displayValue: undefined,
      };
    }
    const dias = summary?.dias_rango ?? 1;
    const promedio =
      dias > 0 ? (summary?.llamadas_rango ?? 0) / dias : 0;
    const rounded = Math.round(promedio * 10) / 10;
    return {
      title: "Promedio diario (rango)",
      subtitle: `En ${dias} día${dias === 1 ? "" : "s"} filtrados`,
      displayValue: rounded.toLocaleString("es-CO", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 1,
      }),
    };
  }, [
    fechaFin,
    filtroEsHoy,
    filtroUnDiaAnterior,
    hoyColombia,
    summary?.dias_rango,
    summary?.llamadas_rango,
  ]);

  useEffect(() => {
    let cancelled = false;
    setFlujoLoading(true);
    setFlujoError(null);
    void api
      .getDashboardFlujoPorHora(token, chartFiltersToParams(filtersFlujo))
      .then((data) => {
        if (!cancelled) setFlujoSeries(data.llamadas_por_hora);
      })
      .catch((e) => {
        if (!cancelled) {
          setFlujoError(e instanceof Error ? e.message : "Error cargando flujo");
          setFlujoSeries([]);
        }
      })
      .finally(() => {
        if (!cancelled) setFlujoLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, filtersFlujo]);

  useEffect(() => {
    let cancelled = false;
    setTopLoading(true);
    setTopError(null);
    void api
      .getDashboardTopMedicos(token, chartFiltersToParams(filtersTop))
      .then((data) => {
        if (!cancelled) setTopMedicos(data.top_medicos);
      })
      .catch((e) => {
        if (!cancelled) {
          setTopError(e instanceof Error ? e.message : "Error cargando Top 5");
          setTopMedicos([]);
        }
      })
      .finally(() => {
        if (!cancelled) setTopLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, filtersTop]);

  useEffect(() => {
    setDoctorPage(1);
  }, [selectedMedicoId, activityDate]);

  useEffect(() => {
    if (selectedMedicoId === "") {
      setDoctorDetail(null);
      return;
    }
    let cancelled = false;
    setDoctorLoading(true);
    void api
      .getDoctorDashboard(token, selectedMedicoId, {
        fecha: activityDate,
        page: doctorPage,
        limit: DOCTOR_PAGE_SIZE,
      })
      .then((data) => {
        if (!cancelled) setDoctorDetail(data);
      })
      .catch(() => {
        if (!cancelled) setDoctorDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDoctorLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedMedicoId, activityDate, doctorPage, token]);

  const flujoDateLabel = formatLongDateFromIso(filtersFlujo.fecha);
  const topDateLabel = formatLongDateFromIso(filtersTop.fecha);
  const fechaHoyApi = summary?.fecha_hoy ?? hoyColombia;
  const kpiDateLabel = formatLongDateFromIso(fechaHoyApi);

  const lineData = useMemo(() => {
    return flujoSeries
      .filter((p) => p.hour >= 6 && p.hour <= 20)
      .map((p) => ({
        ...p,
        label: formatHourLabelBogota(p.hour),
      }));
  }, [flujoSeries]);

  const barData = topMedicos;

  if (kpiLoading && !summary) {
    return <AdminLoader mensaje="Cargando resumen del dashboard..." />;
  }

  if (kpiError || !summary) {
    return (
      <div className="rounded-xl border border-red-100 bg-white p-6 text-red-600 shadow-sm">
        {kpiError ?? "No hay datos del dashboard"}
        <button
          type="button"
          onClick={() => void loadKpis()}
          className="ml-4 text-sm text-rose-600 underline"
        >
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-slate-800">Panel de control</h2>
          <p className="mt-1 text-sm text-gray-500">
            KPIs · hora Colombia
            {filtroEsHoy
              ? ` · ${kpiDateLabel}`
              : ` · filtro ${formatFechaCorta(fechaInicio)} → ${formatFechaCorta(fechaFin)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-slate-50/80 px-3 py-3">
          <label className="text-xs font-medium text-slate-700">
            Desde
            <input
              type="date"
              className={`${selectClass} mt-1 max-w-[11rem]`}
              value={fechaInicio}
              max={hoyColombia}
              onChange={(e) => setFechaInicioSafe(e.target.value)}
            />
          </label>
          <label className="text-xs font-medium text-slate-700">
            Hasta
            <input
              type="date"
              className={`${selectClass} mt-1 max-w-[11rem]`}
              value={fechaFin}
              max={hoyColombia}
              min={fechaInicio}
              onChange={(e) => setFechaFinSafe(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={filtroEsHoy}
            onClick={resetFiltroHoy}
            className="rounded-lg border border-rose-200 bg-white px-3 py-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Hoy
          </button>
        </div>
      </div>

      <section className="relative grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiLoading && summary && (
          <div className="pointer-events-none absolute inset-0 z-10 rounded-xl bg-white/60" aria-hidden />
        )}
        <KpiCard
          title={kpiCard1.title}
          subtitle={kpiCard1.subtitle}
          value={summary.llamadas_rango}
          icon={<PhoneCall className="h-5 w-5" aria-hidden />}
        />
        <KpiCard
          title={kpiCard2.title}
          subtitle={kpiCard2.subtitle}
          value={summary.llamadas_semana}
          displayValue={kpiCard2.displayValue}
          icon={<CalendarDays className="h-5 w-5" aria-hidden />}
        />
        <KpiCard
          title="Pantallas activas"
          subtitle="Conexión en tiempo real"
          value={summary.pantallas_activas}
          icon={<Monitor className="h-5 w-5" aria-hidden />}
        />
        <KpiCard
          title="Médicos activos hoy"
          subtitle={`Hoy · ${formatFechaCorta(fechaHoyApi)} · ${formatLongDateFromIso(fechaHoyApi)}`}
          value={summary.medicos_activos_hoy}
          icon={<Stethoscope className="h-5 w-5" aria-hidden />}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm relative">
          <h3 className="text-base font-semibold text-slate-800 mb-1">
            Flujo de llamadas por hora
          </h3>
          <p className="text-xs text-gray-500 mb-2">{flujoDateLabel} · America/Bogota</p>
          <ChartFiltersBar
            filters={filtersFlujo}
            onChange={setFiltersFlujo}
            sedes={sedes}
            salas={salas}
          />
          {flujoError && (
            <p className="mb-2 text-xs text-red-600">{flujoError}</p>
          )}
          {flujoLoading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/70">
              <AdminLoader variant="compact" mensaje="Actualizando flujo de llamadas..." subtitulo="" />
            </div>
          )}
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lineData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} interval={1} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} width={32} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "0.75rem",
                    border: "1px solid #f1f5f9",
                    fontSize: "0.875rem",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="total"
                  name="Llamadas"
                  stroke={ROSE}
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: ROSE, strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm relative">
          <h3 className="text-base font-semibold text-slate-800">Top 5 médicos con más llamados</h3>
          <p className="text-xs text-gray-500 mt-1 mb-2">{topDateLabel}</p>
          <ChartFiltersBar
            filters={filtersTop}
            onChange={setFiltersTop}
            sedes={sedes}
            salas={salas}
          />
          {topError && <p className="mb-2 text-xs text-red-600">{topError}</p>}
          <div className="h-72 w-full relative">
            {topLoading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70">
                <AdminLoader variant="compact" mensaje="Actualizando ranking médicos..." subtitulo="" />
              </div>
            )}
            {barData.length === 0 ? (
              <p className="text-sm text-gray-500 py-16 text-center">Sin llamadas para este filtro</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 8, right: 8, left: 0, bottom: 48 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis
                    dataKey="medico_nombre"
                    tick={{ fontSize: 10, fill: "#64748b" }}
                    interval={0}
                    angle={-25}
                    textAnchor="end"
                    height={60}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} width={32} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "0.75rem",
                      border: "1px solid #f1f5f9",
                      fontSize: "0.875rem",
                    }}
                  />
                  <Bar dataKey="total" name="Llamadas" fill={ROSE} radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      <ProduccionMedicosPanel token={token} />

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-rose-50 p-2.5 text-[#E11D48]">
              <Stethoscope className="h-5 w-5" aria-hidden />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-slate-800">Actividad por médico</h3>
              <p className="mt-0.5 text-sm text-slate-500">
                Más recientes primero · Detalle paginado por día (Colombia)
              </p>
            </div>
          </div>
          <SectionVisibilitySwitch
            id="switch-actividad-medico"
            visible={mostrarActividadMedico}
            onChange={setMostrarActividadMedico}
          />
        </div>

        <AnimatePresence initial={false}>
          {mostrarActividadMedico && (
            <motion.div
              key="actividad-body"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className="overflow-hidden"
            >
              <div className="mt-6">
                <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <DoctorSearchSelect
                    medicos={medicos}
                    value={selectedMedicoId}
                    onChange={setSelectedMedicoId}
                  />
                  <label className="text-xs font-medium text-slate-600">
                    Fecha
                    <input
                      type="date"
                      className="mt-1 flex h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 focus:border-[#E11D48] focus:outline-none focus:ring-2 focus:ring-rose-100"
                      value={activityDate}
                      onChange={(e) => setActivityDate(e.target.value)}
                    />
                  </label>
                </div>

                {selectedMedicoId === "" && (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                    <Stethoscope className="mb-3 h-10 w-10 opacity-60" aria-hidden />
                    <p className="text-sm">Seleccione un médico y una fecha</p>
                  </div>
                )}

                {selectedMedicoId !== "" && doctorLoading && (
                  <AdminLoader variant="section" mensaje="Cargando detalle del médico..." subtitulo="" />
                )}

                {selectedMedicoId !== "" && !doctorLoading && doctorDetail && (
                  <div>
                    <div className="mb-4 flex flex-wrap items-baseline gap-2 border-b border-slate-100 pb-4">
                      <p className="text-lg font-semibold text-slate-800">{doctorDetail.medico_nombre}</p>
                      <span className="text-sm text-slate-500">
                        · {doctorDetail.total_records} registro(s) ·{" "}
                        {formatLongDateFromIso(doctorDetail.fecha)}
                      </span>
                    </div>

                    {doctorDetail.data.length === 0 ? (
                      <p className="text-sm text-slate-500">Sin llamadas en esta fecha.</p>
                    ) : (
                      <>
                        <div className="overflow-x-auto rounded-xl border border-slate-100">
                          <table className="w-full text-sm">
                            <thead className="bg-slate-50 text-slate-600">
                              <tr>
                                <th className="px-3 py-3 text-left font-medium">Hora (CO)</th>
                                <th className="px-3 py-3 text-left font-medium">Paciente</th>
                                <th className="px-3 py-3 text-left font-medium">Consultorio</th>
                                <th className="px-3 py-3 text-left font-medium">Sala</th>
                                <th className="px-3 py-3 text-left font-medium">Estado</th>
                              </tr>
                            </thead>
                            <tbody className="text-slate-800">
                              {doctorDetail.data.map((row, idx) => (
                                <tr key={`${row.fecha_llamada}-${idx}`} className="border-b border-slate-100">
                                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                                    {formatTimeBogota(row.fecha_llamada)}
                                  </td>
                                  <td className="px-3 py-2.5 font-medium">{row.paciente_nombre}</td>
                                  <td className="px-3 py-2.5">{row.consultorio_numero}</td>
                                  <td className="px-3 py-2.5">{row.sala_nombre}</td>
                                  <td className="px-3 py-2.5">
                                    <span
                                      className={
                                        row.estado === "ACTIVA"
                                          ? "inline-flex rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700"
                                          : "inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600"
                                      }
                                    >
                                      {row.estado === "ACTIVA" ? "Activa" : "Finalizada"}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                          <p className="text-sm text-slate-500">
                            Página {doctorDetail.current_page} de {doctorDetail.total_pages}
                          </p>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={doctorDetail.current_page <= 1}
                              onClick={() => setDoctorPage((p) => Math.max(1, p - 1))}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            >
                              Anterior
                            </button>
                            <button
                              type="button"
                              disabled={doctorDetail.current_page >= doctorDetail.total_pages}
                              onClick={() => setDoctorPage((p) => p + 1)}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            >
                              Siguiente
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </div>
  );
}
