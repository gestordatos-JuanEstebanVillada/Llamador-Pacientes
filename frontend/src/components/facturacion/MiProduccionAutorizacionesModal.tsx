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
import { X } from "lucide-react";
import toast from "react-hot-toast";

import { AdminLoader } from "../admin/AdminLoader";
import { api } from "../../lib/api";
import {
  diasEnMesFromYyyyMm,
  etiquetaMesAnalisis,
  formatFechaCorta,
  getFechaHoyColombia,
  mesActualColombia,
  startOfMonthIsoBogota,
  ultimoDiaMesIso,
} from "../../lib/dateBogota";
import { displayLetraProduccionAut } from "../../lib/produccionAutLetras";
import type { ProduccionAutValorDestacado } from "../../types";

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const labelInput =
  "mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100";

export type MiProduccionAutData = {
  periodo: string;
  mes_analisis?: string;
  fecha_inicio?: string;
  fecha_fin?: string;
  usuario_nombre?: string | null;
  username?: string | null;
  kpis: {
    total_turnos_usuario_mes: number;
    porcentaje_participacion: number;
    promedio_minutos_atencion?: number | null;
    cumplimiento_meta: number;
    turnos_pendientes_meta: number;
    gestion_tiempos_30_min_pct: number;
  };
  datos_destacados: Record<string, ProduccionAutValorDestacado | number>;
  dias_en_mes?: number;
  turnos_por_dia: { dia: number; cantidad: number }[];
  turnos_por_mes: { mes_nombre: string; cantidad: number }[];
  letras_autorizaciones: {
    letra?: string;
    significado_entidad?: string;
    cantidad_turnos: number;
    promedio_minutos_atencion?: number | null;
  }[];
  rangos_tiempo: {
    rango: string;
    cantidad: number;
    porcentaje: number;
    dentro_meta_30_min: boolean;
  }[];
};

function fmtPct(n: number) {
  return `${n.toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

function dd(
  data: MiProduccionAutData | null,
  key: string,
): ProduccionAutValorDestacado | null {
  if (!data?.datos_destacados) return null;
  const raw = data.datos_destacados[key];
  if (raw && typeof raw === "object" && "valor" in raw) return raw as ProduccionAutValorDestacado;
  return null;
}

function badgeCumple(val: string | number | null | undefined) {
  const ok = String(val ?? "").toUpperCase() === "CUMPLE";
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
        ok ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
      }`}
    >
      {ok ? "🟢 Cumple" : "🔴 No cumple"}
    </span>
  );
}

function presetBtnClass(active: boolean) {
  return `rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
    active
      ? "border-rose-300 bg-rose-50 text-rose-800"
      : "border-slate-200 text-slate-700 hover:bg-slate-50"
  }`;
}

export function MiProduccionAutorizacionesModal({
  open,
  onClose,
  token,
  username,
  refreshKey = 0,
}: {
  open: boolean;
  onClose: () => void;
  token: string;
  username: string | null;
  /** Incrementar tras finalizar una ficha para recargar KPIs si el modal está abierto. */
  refreshKey?: number;
}) {
  const [mesAnalisis, setMesAnalisis] = useState(mesActualColombia);
  const [fechaInicio, setFechaInicio] = useState(startOfMonthIsoBogota);
  const [fechaFin, setFechaFin] = useState(getFechaHoyColombia);
  const [data, setData] = useState<MiProduccionAutData | null>(null);
  const [loading, setLoading] = useState(false);
  const tieneDatosRef = useRef(false);

  const resetFiltrosMesActual = useCallback(() => {
    const hoy = getFechaHoyColombia();
    const mes = mesActualColombia();
    setMesAnalisis(mes);
    setFechaInicio(`${mes}-01`);
    setFechaFin(hoy);
  }, []);

  const cargar = useCallback(async () => {
    if (!token) return;
    const initial = !tieneDatosRef.current;
    if (initial) setLoading(true);
    try {
      const res = await api.digiturno.miProduccionAutorizaciones(token, {
        fechaInicio,
        fechaFin,
        mesAnalisis,
      });
      setData(res as MiProduccionAutData);
      tieneDatosRef.current = true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar tu producción");
      if (initial) setData(null);
    } finally {
      setLoading(false);
    }
  }, [token, fechaInicio, fechaFin, mesAnalisis]);

  useEffect(() => {
    if (!open) return;
    tieneDatosRef.current = false;
    resetFiltrosMesActual();
  }, [open, resetFiltrosMesActual]);

  useEffect(() => {
    if (!open || !token) return;
    const timer = window.setTimeout(() => {
      void cargar();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [open, token, cargar]);

  useEffect(() => {
    if (!open || !token || refreshKey === 0) return;
    void cargar();
  }, [open, token, refreshKey, cargar]);

  const aplicarMesAnalisis = (nuevoMes: string) => {
    const hoy = getFechaHoyColombia();
    const mesAct = mesActualColombia();
    setMesAnalisis(nuevoMes);
    setFechaInicio(`${nuevoMes}-01`);
    setFechaFin(nuevoMes === mesAct ? hoy : ultimoDiaMesIso(nuevoMes));
  };

  const onCambioFechaInicio = (valor: string) => {
    const hoy = getFechaHoyColombia();
    let inicio = valor;
    let fin = fechaFin;
    if (inicio > hoy) inicio = hoy;
    if (fin > hoy) fin = hoy;
    if (inicio > fin) fin = inicio;
    setFechaInicio(inicio);
    setFechaFin(fin);
    setMesAnalisis(fin.slice(0, 7));
  };

  const onCambioFechaFin = (valor: string) => {
    const hoy = getFechaHoyColombia();
    let fin = valor > hoy ? hoy : valor;
    let inicio = fechaInicio;
    if (fin < inicio) inicio = fin;
    setFechaFin(fin);
    setFechaInicio(inicio);
    setMesAnalisis(fin.slice(0, 7));
  };

  const presetHoy = () => {
    const h = getFechaHoyColombia();
    setMesAnalisis(h.slice(0, 7));
    setFechaInicio(h);
    setFechaFin(h);
  };

  const presetEsteMes = () => {
    aplicarMesAnalisis(mesActualColombia());
  };

  const presetMesAnterior = () => {
    const [y, m] = mesAnalisis.split("-").map(Number);
    const prev = new Date(Date.UTC(y, m - 2, 1, 12));
    const prevMes = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
    aplicarMesAnalisis(prevMes);
  };

  const hoyColombia = getFechaHoyColombia();
  const mesActual = mesActualColombia();

  const presetActivo = useMemo(() => {
    if (fechaInicio === hoyColombia && fechaFin === hoyColombia) return "hoy" as const;
    if (
      fechaInicio === `${mesActual}-01` &&
      fechaFin === hoyColombia &&
      mesAnalisis === mesActual
    ) {
      return "este-mes" as const;
    }
  const prevMes = (() => {
    const [y, m] = mesActual.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 2, 1, 12));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  })();
    if (mesAnalisis === prevMes && fechaInicio === `${prevMes}-01` && fechaFin === ultimoDiaMesIso(prevMes)) {
      return "mes-anterior" as const;
    }
    return null;
  }, [fechaInicio, fechaFin, mesAnalisis, hoyColombia, mesActual]);

  const kpiTurnos = useMemo(() => {
    if (fechaInicio === hoyColombia && fechaFin === hoyColombia) {
      return {
        title: "Mis turnos hoy",
        sub: formatFechaCorta(hoyColombia),
      };
    }
    if (fechaInicio === `${mesActual}-01` && fechaFin === hoyColombia && mesAnalisis === mesActual) {
      return {
        title: "Mis turnos (hasta hoy)",
        sub: `Del 01 al ${formatFechaCorta(hoyColombia)}`,
      };
    }
    return {
      title: "Mis turnos en el rango",
      sub: `${formatFechaCorta(fechaInicio)} – ${formatFechaCorta(fechaFin)}`,
    };
  }, [fechaInicio, fechaFin, mesAnalisis, hoyColombia, mesActual]);

  const diasDelMes = useMemo(
    () => data?.dias_en_mes ?? diasEnMesFromYyyyMm(mesAnalisis),
    [data?.dias_en_mes, mesAnalisis],
  );

  const tituloDiasMes = useMemo(() => etiquetaMesAnalisis(mesAnalisis), [mesAnalisis]);

  const maxDia = useMemo(() => {
    if (!data?.turnos_por_dia.length) return 0;
    return Math.max(...data.turnos_por_dia.map((d) => d.cantidad));
  }, [data]);

  const chartMes = useMemo(() => {
    if (!data) return null;
    return {
      labels: data.turnos_por_mes.map((m) => m.mes_nombre),
      datasets: [
        {
          label: "Mis turnos",
          data: data.turnos_por_mes.map((m) => m.cantidad),
          backgroundColor: "rgba(225, 29, 72, 0.75)",
        },
      ],
    };
  }, [data]);

  const chartRangos = useMemo(() => {
    if (!data?.rangos_tiempo.length) return null;
    return {
      labels: data.rangos_tiempo.map((r) => r.rango),
      datasets: [
        {
          data: data.rangos_tiempo.map((r) => r.cantidad),
          backgroundColor: data.rangos_tiempo.map((r) =>
            r.dentro_meta_30_min ? "rgba(16, 185, 129, 0.75)" : "rgba(245, 158, 11, 0.85)",
          ),
        },
      ],
    };
  }, [data]);

  if (!open) return null;

  const displayName = data?.usuario_nombre?.trim() || username || "Usuario";

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/50 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mi-produccion-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
          <div>
            <h2 id="mi-produccion-title" className="text-lg font-semibold text-slate-900">
              Mi Producción · {displayName}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              @{data?.username ?? username ?? "—"}{" "}
              <span className="ml-1 rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-900">
                Rol: Autorizaciones
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex shrink-0 flex-wrap items-end gap-2 border-b border-slate-100 px-4 py-3 sm:gap-3 sm:px-5">
          <label className="text-xs font-medium text-slate-600">
            Mes de análisis
            <input
              type="month"
              className={labelInput}
              value={mesAnalisis}
              max={mesActual}
              onChange={(e) => aplicarMesAnalisis(e.target.value)}
            />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Desde
            <input
              type="date"
              className={labelInput}
              value={fechaInicio}
              max={fechaFin}
              onChange={(e) => onCambioFechaInicio(e.target.value)}
            />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Hasta
            <input
              type="date"
              className={labelInput}
              value={fechaFin}
              min={fechaInicio}
              max={hoyColombia}
              onChange={(e) => onCambioFechaFin(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={presetHoy} className={presetBtnClass(presetActivo === "hoy")}>
              Hoy
            </button>
            <button
              type="button"
              onClick={presetEsteMes}
              className={presetBtnClass(presetActivo === "este-mes")}
            >
              Este mes
            </button>
            <button
              type="button"
              onClick={presetMesAnterior}
              className={presetBtnClass(presetActivo === "mes-anterior")}
            >
              Mes anterior
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {loading && !data ? (
            <AdminLoader mensaje="Cargando tu producción…" subtitulo="" />
          ) : !data ? (
            <p className="text-sm text-slate-500">Sin datos para el filtro seleccionado.</p>
          ) : (
            <div className={`space-y-5 ${loading ? "opacity-70 transition-opacity" : ""}`}>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Kpi title={kpiTurnos.title} value={String(data.kpis.total_turnos_usuario_mes)} sub={kpiTurnos.sub} />
                <Kpi title="Participación en el área" value={fmtPct(data.kpis.porcentaje_participacion)} />
                <Kpi
                  title="Promedio atención"
                  value={
                    data.kpis.promedio_minutos_atencion != null
                      ? `${data.kpis.promedio_minutos_atencion} min`
                      : "—"
                  }
                />
                <Kpi
                  title="Cumplimiento meta"
                  value={`${data.kpis.total_turnos_usuario_mes} / ${data.kpis.cumplimiento_meta}`}
                  sub={
                    data.kpis.turnos_pendientes_meta > 0
                      ? `Pendientes: ${data.kpis.turnos_pendientes_meta}`
                      : "Meta alcanzada"
                  }
                />
              </div>

              <section>
                <h3 className="mb-2 text-sm font-semibold text-slate-800">Datos destacados</h3>
                <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  <Cel label="Días trabajo presencial" cell={dd(data, "dias_trabajo_presencial")} />
                  <Cel label="Mayor cantidad turnos" cell={dd(data, "mayor_cantidad_turnos")} />
                  <Cel label="Día mayor reporte" cell={dd(data, "dia_mayor_reporte")} />
                  <Cel label="Menor cantidad turnos" cell={dd(data, "menor_cantidad_turnos")} />
                  <Cel label="Día menor reporte" cell={dd(data, "dia_menor_reporte")} />
                  <Cel label="Promedio turnos × día" cell={dd(data, "promedio_turnos_dia")} />
                  <Cel label="Turnos cancelados" cell={dd(data, "turnos_cancelados")} />
                  <Cel label="Meta mensual" cell={dd(data, "cumplimiento_mensual_meta")} />
                  <Cel label="Pendientes meta" cell={dd(data, "turnos_pendientes_meta")} />
                  <div className="rounded-lg border border-slate-100 bg-slate-50 px-2 py-2">
                    <dt className="text-[11px] text-slate-500">Estado gestión sala</dt>
                    <dd className="mt-1">{badgeCumple(dd(data, "estado_gestion_sala")?.valor)}</dd>
                  </div>
                  <Cel label="Meta tiempos ≤30 min" cell={dd(data, "meta_tiempos_gestion_sala_pct")} suffix="%" />
                  <Cel label="Gestión tiempos atención" cell={dd(data, "gestion_tiempos_atencion_pct")} suffix="%" />
                  <div className="rounded-lg border border-slate-100 bg-slate-50 px-2 py-2">
                    <dt className="text-[11px] text-slate-500">Cumplimiento oportunidad</dt>
                    <dd className="mt-1">{badgeCumple(dd(data, "cumplimiento_oportunidad")?.valor)}</dd>
                  </div>
                </dl>
              </section>

              <section>
                <h3 className="mb-2 text-sm font-semibold text-slate-800">
                  Días 1 al {diasDelMes} · {tituloDiasMes}
                </h3>
                <div className="grid grid-cols-7 gap-1 sm:grid-cols-11">
                  {data.turnos_por_dia.map((d) => (
                    <div
                      key={d.dia}
                      className={`rounded border px-1 py-1 text-center text-[10px] ${
                        d.cantidad > 0 && d.cantidad === maxDia
                          ? "border-emerald-300 bg-emerald-50 font-bold"
                          : "border-slate-100 bg-slate-50"
                      }`}
                    >
                      <div className="text-slate-400">{d.dia}</div>
                      <div>{d.cantidad}</div>
                    </div>
                  ))}
                </div>
              </section>

              {chartMes && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold text-slate-800">Mis turnos por mes</h3>
                  <Bar data={chartMes} options={{ responsive: true, plugins: { legend: { display: false } } }} />
                </section>
              )}

              {data.letras_autorizaciones.length > 0 && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold text-slate-800">Mis turnos por entidad</h3>
                  <div className="overflow-x-auto rounded-xl border border-slate-100">
                    <table className="min-w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="px-2 py-2">Letra</th>
                          <th className="px-2 py-2">Entidad</th>
                          <th className="px-2 py-2">Cantidad</th>
                          <th className="px-2 py-2">Prom. min</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.letras_autorizaciones.map((l, i) => (
                          <tr key={i} className="border-t border-slate-100">
                            <td className="px-2 py-1.5 font-medium">
                              {displayLetraProduccionAut(l.letra ?? "—")}
                            </td>
                            <td className="px-2 py-1.5">{l.significado_entidad}</td>
                            <td className="px-2 py-1.5">{l.cantidad_turnos}</td>
                            <td className="px-2 py-1.5">{l.promedio_minutos_atencion ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {chartRangos && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold text-slate-800">Rangos de tiempo de atención</h3>
                  <Bar data={chartRangos} options={{ responsive: true, plugins: { legend: { display: false } } }} />
                  <table className="mt-2 w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-slate-500">
                        <th className="py-1">Rango</th>
                        <th>Cant.</th>
                        <th>%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rangos_tiempo.map((r) => (
                        <tr key={r.rango} className={r.dentro_meta_30_min ? "bg-emerald-50/60" : undefined}>
                          <td className="py-1">{r.rango}</td>
                          <td>{r.cantidad}</td>
                          <td>{fmtPct(r.porcentaje)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Kpi({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-1 text-lg font-bold text-slate-900">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-slate-600">{sub}</p> : null}
    </div>
  );
}

function Cel({
  label,
  cell,
  suffix,
}: {
  label: string;
  cell: ProduccionAutValorDestacado | null;
  suffix?: string;
}) {
  return (
    <div className="rounded-lg border border-slate-100 bg-white px-2 py-2">
      <dt className="text-[11px] text-slate-500">{label}</dt>
      <dd className="text-sm font-semibold text-slate-900">
        {cell?.valor ?? "—"}
        {suffix && cell?.valor != null ? suffix : ""}
      </dd>
    </div>
  );
}