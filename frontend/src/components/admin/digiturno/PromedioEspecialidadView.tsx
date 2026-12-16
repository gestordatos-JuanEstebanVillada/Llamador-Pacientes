import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";
import { Bar, Line } from "react-chartjs-2";
import { Search } from "lucide-react";
import toast from "react-hot-toast";

import { AdminLoader } from "../AdminLoader";
import { Modal } from "../Modal";
import { CustomSelect } from "../../ui/CustomSelect";
import { api } from "../../../lib/api";
import {
  formatFechaCorta,
  getFechaHoyColombia,
  mesActualColombia,
  startOfMonthIsoBogota,
  ultimoDiaMesIso,
} from "../../../lib/dateBogota";
import { normalizeSearchText } from "../../../lib/searchText";
import { ProduccionTablaPaginationBar } from "./ProduccionTablaPaginationBar";
import type { PromedioEspecialidadResponse, Sede } from "../../../types";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
);

const PAGE_SIZE = 10;

const labelInput =
  "mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100";

function presetBtnClass(active: boolean) {
  return `rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
    active
      ? "border-rose-300 bg-rose-50 text-rose-800"
      : "border-slate-200 text-slate-700 hover:bg-slate-50"
  }`;
}

function KpiCard({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
      {sub ? <p className="mt-1 text-xs text-slate-500">{sub}</p> : null}
    </div>
  );
}

function fmtPct(n: number) {
  return `${n.toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

export function PromedioEspecialidadView({ token, sedes }: { token: string; sedes: Sede[] }) {
  const hoy = getFechaHoyColombia();
  const [fechaInicio, setFechaInicio] = useState(hoy);
  const [fechaFin, setFechaFin] = useState(hoy);
  const [sedeId, setSedeId] = useState<number | "">("");
  const [especialidadFiltro, setEspecialidadFiltro] = useState("");
  const [busquedaTabla, setBusquedaTabla] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [data, setData] = useState<PromedioEspecialidadResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const tieneDatosRef = useRef(false);
  const [modalDia, setModalDia] = useState<PromedioEspecialidadResponse["especialidades"][0] | null>(
    null,
  );

  const cargar = useCallback(async () => {
    if (!token) return;
    const initial = !tieneDatosRef.current;
    if (initial) setLoading(true);
    try {
      const res = await api.digiturno.promedioEspecialidad(token, {
        fechaInicio,
        fechaFin,
        sedeId: sedeId === "" ? undefined : sedeId,
        especialidad: especialidadFiltro || undefined,
      });
      setData(res);
      tieneDatosRef.current = true;
      setCurrentPage(1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar el reporte");
      if (initial) setData(null);
    } finally {
      setLoading(false);
    }
  }, [token, fechaInicio, fechaFin, sedeId, especialidadFiltro]);

  useEffect(() => {
    const t = window.setTimeout(() => void cargar(), 200);
    return () => window.clearTimeout(t);
  }, [cargar]);

  useEffect(() => {
    setCurrentPage(1);
  }, [busquedaTabla, fechaInicio, fechaFin, sedeId, especialidadFiltro]);

  const presetHoy = () => {
    setFechaInicio(hoy);
    setFechaFin(hoy);
  };

  const preset7d = () => {
    const end = hoy;
    const [y, m, d] = hoy.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12));
    dt.setUTCDate(dt.getUTCDate() - 6);
    const start = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(dt);
    setFechaInicio(start);
    setFechaFin(end);
  };

  const presetEsteMes = () => {
    const mes = mesActualColombia();
    setFechaInicio(startOfMonthIsoBogota);
    setFechaFin(mes === hoy.slice(0, 7) ? hoy : ultimoDiaMesIso(mes));
  };

  const presetMesAnterior = () => {
    const [y, m] = mesActualColombia().split("-").map(Number);
    const prev = new Date(Date.UTC(y, m - 2, 1, 12));
    const prevMes = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
    setFechaInicio(`${prevMes}-01`);
    setFechaFin(ultimoDiaMesIso(prevMes));
  };

  const filasFiltradas = useMemo(() => {
    const q = normalizeSearchText(busquedaTabla);
    const rows = data?.especialidades ?? [];
    if (!q) return rows;
    return rows.filter(
      (r) =>
        normalizeSearchText(r.ideesp).includes(q) || normalizeSearchText(r.especialidad).includes(q),
    );
  }, [data, busquedaTabla]);

  const totalRegistros = filasFiltradas.length;
  const totalPaginas = Math.max(1, Math.ceil(totalRegistros / PAGE_SIZE));
  const paginaSegura = Math.min(currentPage, totalPaginas);
  const inicioIndice = (paginaSegura - 1) * PAGE_SIZE;
  const filasPaginadas = filasFiltradas.slice(inicioIndice, inicioIndice + PAGE_SIZE);

  const catalogoOpts = useMemo(() => {
    const base = [{ value: "", label: "Todas las especialidades" }];
    const fromApi = (data?.catalogo_especialidades ?? []).map((c) => ({
      value: c.ideesp || c.especialidad,
      label: c.ideesp ? `${c.especialidad} (${c.ideesp})` : c.especialidad,
    }));
    return [...base, ...fromApi];
  }, [data?.catalogo_especialidades]);

  const sedeOpts = useMemo(
    () => [
      { value: "", label: "Todas las sedes" },
      ...sedes.map((s) => ({ value: s.id, label: s.nombre })),
    ],
    [sedes],
  );

  const chartEsp = useMemo(() => {
    const rows = data?.especialidades ?? [];
    const top = rows.slice(0, 20);
    return {
      labels: top.map((r) => r.especialidad),
      datasets: [
        {
          label: "Total fichas",
          data: top.map((r) => r.total_fichas),
          backgroundColor: "rgba(225, 29, 72, 0.75)",
        },
        {
          label: "Total llamados",
          data: top.map((r) => r.total_llamados),
          backgroundColor: "rgba(14, 165, 233, 0.7)",
        },
      ],
    };
  }, [data]);

  const chartEspHeight = Math.max(280, (data?.especialidades.length ?? 0) * 28);

  const chartTendencia = useMemo(() => {
    const ev = data?.evolucion_diaria ?? [];
    return {
      labels: ev.map((e) => formatFechaCorta(e.fecha)),
      datasets: [
        {
          label: "Fichas",
          data: ev.map((e) => e.fichas),
          borderColor: "rgb(225, 29, 72)",
          backgroundColor: "rgba(225, 29, 72, 0.15)",
          tension: 0.25,
        },
        {
          label: "Llamados",
          data: ev.map((e) => e.llamados),
          borderColor: "rgb(14, 165, 233)",
          backgroundColor: "rgba(14, 165, 233, 0.12)",
          tension: 0.25,
        },
      ],
    };
  }, [data]);

  if (loading && !data) {
    return <AdminLoader mensaje="Cargando promedio por especialidad…" subtitulo="Cruzando fichas con citas CNCIT" />;
  }

  const kpis = data?.kpis;

  return (
    <div className="space-y-6 pb-10">
      <header>
        <h1 className="text-xl font-semibold text-slate-900">Promedio por Especialidad</h1>
        <p className="mt-1 text-sm text-slate-600">
          Fichas emitidas y llamados por especialidad (cruce CNCIT / INESP, misma lógica que Consultar cédula).
        </p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-slate-600">
            Desde
            <input
              type="date"
              className={labelInput}
              value={fechaInicio}
              max={hoy}
              onChange={(e) => {
                let v = e.target.value;
                if (v > hoy) v = hoy;
                setFechaInicio(v);
                if (v > fechaFin) setFechaFin(v);
              }}
            />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Hasta
            <input
              type="date"
              className={labelInput}
              value={fechaFin}
              max={hoy}
              onChange={(e) => {
                let v = e.target.value > hoy ? hoy : e.target.value;
                setFechaFin(v);
                if (v < fechaInicio) setFechaInicio(v);
              }}
            />
          </label>
          <div className="min-w-[11rem] flex-1">
            <span className="text-xs font-medium text-slate-600">Sede</span>
            <CustomSelect
              className="mt-1"
              value={sedeId}
              options={sedeOpts}
              onChange={(v) => setSedeId(v === "" ? "" : Number(v))}
            />
          </div>
          <div className="min-w-[14rem] flex-1">
            <span className="text-xs font-medium text-slate-600">Especialidad</span>
            <CustomSelect
              className="mt-1"
              searchable
              value={especialidadFiltro}
              placeholder="Filtrar especialidad…"
              options={catalogoOpts}
              onChange={(v) => setEspecialidadFiltro(String(v))}
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={presetBtnClass(fechaInicio === hoy && fechaFin === hoy)} onClick={presetHoy}>
            Hoy
          </button>
          <button type="button" className={presetBtnClass(false)} onClick={preset7d}>
            Últimos 7 días
          </button>
          <button type="button" className={presetBtnClass(false)} onClick={presetEsteMes}>
            Este mes
          </button>
          <button type="button" className={presetBtnClass(false)} onClick={presetMesAnterior}>
            Mes anterior
          </button>
        </div>
      </section>

      {kpis ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard title="Total fichas emitidas" value={String(kpis.total_fichas)} />
          <KpiCard
            title="Total llamados realizados"
            value={String(kpis.total_llamados)}
            sub={`Ventanilla: ${kpis.llamados_ventanilla} · Médico: ${kpis.llamados_medico}`}
          />
          <KpiCard
            title="Promedio fichas / día"
            value={String(kpis.promedio_fichas_dia)}
            sub={`${kpis.dias_rango} día(s) en el rango`}
          />
          <KpiCard
            title="Especialidad top"
            value={kpis.especialidad_top_nombre ?? "—"}
            sub={
              kpis.especialidad_top_promedio_fichas_dia != null
                ? `Prom. ${kpis.especialidad_top_promedio_fichas_dia} fichas/día`
                : undefined
            }
          />
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Fichas y llamados por especialidad (top 20)">
          <div style={{ height: chartEspHeight, maxHeight: 720 }}>
            <Bar
              data={chartEsp}
              options={{
                indexAxis: "y",
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: "bottom" },
                  tooltip: {
                    callbacks: {
                      afterBody: (items) => {
                        const idx = items[0]?.dataIndex;
                        const topRows = data?.especialidades.slice(0, 20) ?? [];
                        const r = idx != null ? topRows[idx] : undefined;
                        if (!r) return "";
                        return `Prom. fichas/día: ${r.promedio_fichas_dia}\nProm. llamados/día: ${r.promedio_llamados_dia}`;
                      },
                    },
                  },
                },
              }}
            />
          </div>
        </ChartCard>
        <ChartCard title="Tendencia diaria (fichas y llamados)">
          <div className="h-72">
            <Line
              data={chartTendencia}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: "bottom" } },
                scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
              }}
            />
          </div>
        </ChartCard>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-slate-800">Detalle por especialidad</h2>
          <TablaSearchBox value={busquedaTabla} onChange={setBusquedaTabla} />
        </div>
        <EspecialidadTable rows={filasPaginadas} onVerDia={setModalDia} />
        <ProduccionTablaPaginationBar
          total={totalRegistros}
          page={paginaSegura}
          pageSize={PAGE_SIZE}
          onPageChange={setCurrentPage}
          ariaLabel="Paginación detalle por especialidad"
          className="border-t border-slate-100 px-4 py-3"
        />
      </section>

      <Modal
        open={!!modalDia}
        title={modalDia ? `Detalle diario · ${modalDia.especialidad}` : ""}
        onClose={() => setModalDia(null)}
        onSubmit={(e) => {
          e.preventDefault();
          setModalDia(null);
        }}
        submitLabel="Cerrar"
      >
        {modalDia ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-slate-500">
                <th className="py-2 pr-2">Fecha</th>
                <th className="py-2 pr-2">Fichas</th>
                <th className="py-2">Llamados</th>
              </tr>
            </thead>
            <tbody>
              {modalDia.detalle_diario
                .filter((d) => d.fichas > 0 || d.llamados > 0)
                .map((d) => (
                  <tr key={d.fecha} className="border-b border-slate-50">
                    <td className="py-2 pr-2">{formatFechaCorta(d.fecha)}</td>
                    <td className="py-2 pr-2 tabular-nums">{d.fichas}</td>
                    <td className="py-2 tabular-nums">{d.llamados}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        ) : null}
      </Modal>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold text-slate-800">{title}</h2>
      {children}
    </div>
  );
}

function TablaSearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative w-full max-w-xs">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        type="search"
        placeholder="Buscar IDEESP o nombre…"
        className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-2 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function EspecialidadTable({
  rows,
  onVerDia,
}: {
  rows: PromedioEspecialidadResponse["especialidades"];
  onVerDia: (r: PromedioEspecialidadResponse["especialidades"][0]) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50/80 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <th className="px-4 py-3">Código (IDEESP)</th>
            <th className="px-4 py-3">Especialidad</th>
            <th className="px-4 py-3">Total fichas</th>
            <th className="px-4 py-3">Total llamados</th>
            <th className="px-4 py-3">Prom. fichas / día</th>
            <th className="px-4 py-3">Prom. llamados / día</th>
            <th className="px-4 py-3">Prom. espera (min)</th>
            <th className="px-4 py-3">% Participación</th>
            <th className="px-4 py-3">Acción</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                Sin datos para los filtros seleccionados.
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr key={`${r.ideesp}-${r.especialidad}`} className="border-b border-slate-50 hover:bg-slate-50/50">
                <td className="px-4 py-3 font-mono text-xs text-slate-600">{r.ideesp || "—"}</td>
                <td className="max-w-[14rem] px-4 py-3 font-medium text-slate-800">{r.especialidad}</td>
                <td className="px-4 py-3 tabular-nums">{r.total_fichas}</td>
                <td className="px-4 py-3 tabular-nums">{r.total_llamados}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-800 tabular-nums">
                    {r.promedio_fichas_dia}
                  </span>
                </td>
                <td className="px-4 py-3 tabular-nums">{r.promedio_llamados_dia}</td>
                <td className="px-4 py-3 tabular-nums">{r.promedio_espera_min ?? "—"}</td>
                <td className="px-4 py-3 tabular-nums">{fmtPct(r.porcentaje_participacion)}</td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => onVerDia(r)}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                  >
                    Ver por día
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
