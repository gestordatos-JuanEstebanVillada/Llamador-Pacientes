import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
import { RefreshCw, Search, X } from "lucide-react";
import toast from "react-hot-toast";

import { api } from "../../../lib/api";
import {
  diasEnMesFromYyyyMm,
  etiquetaMesAnalisis,
  getFechaHoyColombia,
  mesActualColombia,
  startOfMonthIsoBogota,
  ultimoDiaMesIso,
} from "../../../lib/dateBogota";
import { displayLetraProduccionAut } from "../../../lib/produccionAutLetras";
import { normalizeSearchText } from "../../../lib/searchText";
import type {
  ProduccionAutCatalogoLetraRow,
  ProduccionAutorizacionesResponse,
  ProduccionAutValorDestacado,
} from "../../../types";
import { AdminLoader } from "../AdminLoader";
import { CustomSelect } from "../../ui/CustomSelect";
import { Modal } from "../Modal";
import { ProduccionOperadoresRendimientoSection } from "./ProduccionOperadoresRendimientoSection";

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const labelInput =
  "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100";

function fmtPct(n: number) {
  return `${n.toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

function valorDest(
  data: ProduccionAutorizacionesResponse | null,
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

export function ProduccionAutorizacionesView({ token }: { token: string }) {
  const hoyColombia = getFechaHoyColombia();
  const mesActual = mesActualColombia();
  const [mesAnalisis, setMesAnalisis] = useState(mesActual);
  const [fechaInicio, setFechaInicio] = useState(startOfMonthIsoBogota);
  const [fechaFin, setFechaFin] = useState(hoyColombia);
  const [usuarioId, setUsuarioId] = useState<number | "">("");
  const [data, setData] = useState<ProduccionAutorizacionesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const tieneDatosRef = useRef(false);
  const [modalEdit, setModalEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    dias_trabajo_presencial: "30",
    cumplimiento_mensual_meta: "1000",
    meta_tiempos_gestion_sala_pct: "80",
  });
  const [drawerLetras, setDrawerLetras] = useState(false);
  const [borradorLetrasActivas, setBorradorLetrasActivas] = useState<Set<string>>(new Set());
  const [busquedaLetrasDrawer, setBusquedaLetrasDrawer] = useState("");
  const [guardandoLetras, setGuardandoLetras] = useState(false);

  const cargar = useCallback(
    async (opts?: { initial?: boolean }) => {
      const initial = opts?.initial ?? !tieneDatosRef.current;
      if (initial) setLoading(true);
      else setRefreshing(true);
      try {
        const res = await api.digiturno.produccionAutorizaciones(token, {
          fechaInicio,
          fechaFin,
          mesAnalisis,
          usuarioId: usuarioId === "" ? undefined : usuarioId,
        });
        setData(res);
        tieneDatosRef.current = true;
        setForm({
          dias_trabajo_presencial: String(res.config.dias_trabajo_presencial ?? 30),
          cumplimiento_mensual_meta: String(res.config.cumplimiento_mensual_meta ?? 1000),
          meta_tiempos_gestion_sala_pct: String(res.config.meta_tiempos_gestion_sala_pct ?? 80),
        });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Error al cargar producción autorizaciones");
        if (initial) {
          setData(null);
          tieneDatosRef.current = false;
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, fechaInicio, fechaFin, mesAnalisis, usuarioId],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void cargar();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [cargar]);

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

  const usuarioOptions = useMemo(
    () => [
      { value: "", label: "Todos los usuarios de Autorizaciones" },
      ...(data?.usuarios_disponibles ?? []).map((u) => ({
        value: u.usuario_id,
        label: `${u.nombre} (@${u.username})`,
      })),
    ],
    [data],
  );

  const maxDia = useMemo(() => {
    if (!data?.turnos_por_dia.length) return 0;
    return Math.max(...data.turnos_por_dia.map((d) => d.cantidad));
  }, [data]);

  const minDiaPos = useMemo(() => {
    const withData = (data?.turnos_por_dia ?? []).filter((d) => d.cantidad > 0);
    if (!withData.length) return 0;
    return Math.min(...withData.map((d) => d.cantidad));
  }, [data]);

  const chartMes = useMemo(() => {
    if (!data) return null;
    return {
      labels: data.turnos_por_mes.map((m) => m.mes_nombre),
      datasets: [
        {
          label: "Turnos atendidos",
          data: data.turnos_por_mes.map((m) => m.cantidad),
          backgroundColor: "rgba(225, 29, 72, 0.75)",
        },
      ],
    };
  }, [data]);

  const diasDelMes = useMemo(
    () => data?.dias_en_mes ?? diasEnMesFromYyyyMm(mesAnalisis),
    [data?.dias_en_mes, mesAnalisis],
  );

  const catalogoLetras = data?.catalogo_letras ?? [];
  const activasCount = useMemo(
    () => catalogoLetras.filter((c) => c.activa).length,
    [catalogoLetras],
  );

  const abrirDrawerLetras = () => {
    const activas = new Set(catalogoLetras.filter((c) => c.activa).map((c) => c.letra));
    setBorradorLetrasActivas(activas);
    setBusquedaLetrasDrawer("");
    setDrawerLetras(true);
  };

  const chartLetras = useMemo(() => {
    if (!data?.letras_autorizaciones.length) return null;
    const top = [...data.letras_autorizaciones]
      .sort((a, b) => b.cantidad_turnos - a.cantidad_turnos)
      .slice(0, 12);
    return {
      labels: top.map(
        (l) =>
          `${displayLetraProduccionAut(l.letra ?? "?")} · ${(l.significado_entidad ?? "").slice(0, 28)}`,
      ),
      datasets: [
        {
          label: "Turnos",
          data: top.map((l) => l.cantidad_turnos),
          backgroundColor: "rgba(14, 165, 233, 0.75)",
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
          label: "Turnos",
          data: data.rangos_tiempo.map((r) => r.cantidad),
          backgroundColor: data.rangos_tiempo.map((r) =>
            r.dentro_meta_30_min ? "rgba(16, 185, 129, 0.75)" : "rgba(245, 158, 11, 0.8)",
          ),
        },
      ],
    };
  }, [data]);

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

  const guardarMetas = async () => {
    if (!data) return;
    setSaving(true);
    try {
      await api.digiturno.guardarProduccionAutParametros(token, {
        anio_mes: mesAnalisis,
        usuario_id: usuarioId === "" ? undefined : usuarioId,
        dias_trabajo_presencial: Number(form.dias_trabajo_presencial),
        cumplimiento_mensual_meta: Number(form.cumplimiento_mensual_meta),
        meta_tiempos_gestion_sala_pct: Number(form.meta_tiempos_gestion_sala_pct),
      });
      toast.success("Metas guardadas");
      setModalEdit(false);
      await cargar({ initial: false });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  const recalcularAuto = async () => {
    if (!data) return;
    if (!window.confirm("¿Restaurar cálculo automático y limpiar sobrescrituras manuales?")) return;
    setSaving(true);
    try {
      await api.digiturno.guardarProduccionAutParametros(token, {
        anio_mes: mesAnalisis,
        usuario_id: usuarioId === "" ? undefined : usuarioId,
        reset_overrides: true,
      });
      toast.success("Valores restaurados al cálculo automático");
      await cargar({ initial: false });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setSaving(false);
    }
  };

  const dd = (key: string) => valorDest(data, key);
  const tituloDiasMes = etiquetaMesAnalisis(mesAnalisis);

  const guardarSeleccionLetras = async () => {
    setGuardandoLetras(true);
    try {
      await api.digiturno.guardarProduccionAutLetras(token, [...borradorLetrasActivas]);
      toast.success("Selección de letras guardada");
      setDrawerLetras(false);
      await cargar({ initial: false });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar la selección");
    } finally {
      setGuardandoLetras(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Producción Autorizaciones</h1>
          <p className="mt-1 text-sm text-slate-500">
            Analítica de gestión, metas y tiempos por usuario de autorizaciones (hora Colombia).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void cargar({ initial: false })}
          disabled={refreshing}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          Actualizar
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="text-sm font-medium text-slate-700">
          Mes de análisis
          <input
            type="month"
            className={labelInput}
            value={mesAnalisis}
            max={mesActual}
            onChange={(e) => aplicarMesAnalisis(e.target.value)}
          />
        </label>
        <label className="text-sm text-slate-700">
          Desde
          <input
            type="date"
            className={labelInput}
            value={fechaInicio}
            max={fechaFin}
            onChange={(e) => onCambioFechaInicio(e.target.value)}
          />
        </label>
        <label className="text-sm text-slate-700">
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
          <button type="button" onClick={presetHoy} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50">
            Hoy
          </button>
          <button type="button" onClick={presetEsteMes} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50">
            Este mes
          </button>
          <button type="button" onClick={presetMesAnterior} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50">
            Mes anterior
          </button>
        </div>
        <label className="min-w-[240px] flex-1 text-sm text-slate-700">
          Usuario Autorizaciones
          <CustomSelect
            className="mt-1"
            value={usuarioId}
            options={usuarioOptions}
            onChange={(v) => setUsuarioId(v === "" ? "" : Number(v))}
          />
        </label>
      </div>

      {loading && !data ? (
        <AdminLoader mensaje="Cargando analítica de autorizaciones…" subtitulo="" />
      ) : !data ? (
        <p className="text-sm text-slate-500">Sin datos para el filtro seleccionado.</p>
      ) : (
        <div className={refreshing ? "space-y-6 opacity-70 transition-opacity" : "space-y-6"}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard title="Total turnos (área)" value={String(data.kpis.total_turnos_area)} />
            <KpiCard
              title={data.usuario_nombre ? `Turnos · ${data.usuario_nombre}` : "Total turnos (filtro)"}
              value={String(data.kpis.total_turnos_usuario)}
              extra={
                usuarioId !== "" ? (
                  <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                    {fmtPct(data.kpis.participacion_pct)}
                  </span>
                ) : null
              }
            />
            <KpiCard title="Meta mensual" value={String(data.kpis.cumplimiento_meta)} />
            <KpiCard
              title="Pendientes meta"
              value={String(data.kpis.turnos_pendientes_meta)}
              tone={data.kpis.turnos_pendientes_meta > 0 ? "warn" : "ok"}
            />
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900">Datos destacados</h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalEdit(true)}
                  className="rounded-xl border border-rose-200 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
                >
                  Editar casillas / metas
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void recalcularAuto()}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50"
                >
                  Recalcular automático
                </button>
              </div>
            </div>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Destacado label="Días trabajo presencial" cell={dd("dias_trabajo_presencial")} />
              <Destacado label="Mayor cantidad turnos" cell={dd("mayor_cantidad_turnos")} />
              <Destacado label="Día mayor reporte" cell={dd("dia_mayor_reporte")} />
              <Destacado label="Menor cantidad turnos" cell={dd("menor_cantidad_turnos")} />
              <Destacado label="Día menor reporte" cell={dd("dia_menor_reporte")} />
              <Destacado label="Promedio turnos × día" cell={dd("promedio_turnos_dia")} />
              <Destacado label="Turnos cancelados" cell={dd("turnos_cancelados")} />
              <Destacado label="Cumplimiento meta" cell={dd("cumplimiento_mensual_meta")} />
              <Destacado label="Promedio turnos × mes" cell={dd("promedio_turnos_mes")} />
              <Destacado
                label="Pendientes meta"
                cell={dd("turnos_pendientes_meta")}
                highlight={
                  Number(dd("turnos_pendientes_meta")?.valor ?? 0) > 0 ? "warn" : "ok"
                }
              />
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2">
                <dt className="text-xs text-slate-500">Estado gestión en sala</dt>
                <dd className="mt-1">{badgeCumple(dd("estado_gestion_sala")?.valor)}</dd>
              </div>
              <Destacado label="Meta tiempos ≤30 min (%)" cell={dd("meta_tiempos_gestion_sala_pct")} suffix="%" />
              <Destacado
                label="Gestión tiempos atención"
                cell={dd("gestion_tiempos_atencion_pct")}
                suffix="%"
                highlight={
                  Number(dd("gestion_tiempos_atencion_pct")?.valor ?? 0) >=
                  Number(dd("meta_tiempos_gestion_sala_pct")?.valor ?? 80)
                    ? "ok"
                    : "warn"
                }
              />
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2">
                <dt className="text-xs text-slate-500">Cumplimiento oportunidad</dt>
                <dd className="mt-1">{badgeCumple(dd("cumplimiento_oportunidad")?.valor)}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-lg font-semibold">
              Días 1 al {diasDelMes} · {tituloDiasMes}
            </h2>
            <div className="grid grid-cols-7 gap-1 sm:grid-cols-10 md:grid-cols-11">
              {data.turnos_por_dia.map((d) => {
                const isMax = d.cantidad > 0 && d.cantidad === maxDia;
                const isMin = d.cantidad > 0 && d.cantidad === minDiaPos;
                return (
                  <div
                    key={d.dia}
                    title={`Día ${d.dia}: ${d.cantidad} turnos`}
                    className={`rounded-lg border px-1 py-2 text-center text-xs ${
                      isMax
                        ? "border-emerald-300 bg-emerald-50 font-bold text-emerald-900"
                        : isMin
                          ? "border-amber-300 bg-amber-50 font-semibold"
                          : "border-slate-100 bg-slate-50"
                    }`}
                  >
                    <div className="text-[10px] text-slate-500">{d.dia}</div>
                    <div>{d.cantidad}</div>
                  </div>
                );
              })}
            </div>
          </section>

          {chartMes && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-lg font-semibold">Cantidad de turnos por mes</h2>
              <Bar data={chartMes} options={{ responsive: true, plugins: { legend: { display: false } } }} />
            </section>
          )}

          <section className="grid gap-4 lg:grid-cols-2">
            {!chartLetras && catalogoLetras.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">Turnos por entidad (letras)</h2>
                  <button
                    type="button"
                    onClick={abrirDrawerLetras}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Seleccionar letras ({activasCount} de {catalogoLetras.length})
                  </button>
                </div>
                <p className="mt-2 text-sm text-slate-500">
                  Active letras en el catálogo o amplíe el rango de fechas para ver la gráfica.
                </p>
              </div>
            )}
            {chartLetras && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">Turnos por entidad (letras)</h2>
                  <button
                    type="button"
                    onClick={abrirDrawerLetras}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Seleccionar letras ({activasCount} de {catalogoLetras.length || "—"})
                  </button>
                </div>
                <Bar
                  data={chartLetras}
                  options={{
                    indexAxis: "y",
                    responsive: true,
                    plugins: { legend: { display: false } },
                    scales: { y: { ticks: { font: { size: 10 } } } },
                  }}
                />
              </div>
            )}
            {chartRangos && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="mb-3 text-lg font-semibold">Rangos de tiempo de atención</h2>
                <Bar data={chartRangos} options={{ responsive: true, plugins: { legend: { display: false } } }} />
                <table className="mt-4 w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-slate-500">
                      <th className="py-2">Rango</th>
                      <th>Cant.</th>
                      <th>%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rangos_tiempo.map((r) => (
                      <tr key={r.rango_key} className={r.dentro_meta_30_min ? "bg-emerald-50/50" : ""}>
                        <td className="py-1.5">{r.rango}</td>
                        <td>{r.cantidad}</td>
                        <td>{fmtPct(r.porcentaje)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <LetrasTable
              rows={data.letras_autorizaciones}
              activasCount={activasCount}
              totalLetras={catalogoLetras.length}
              onSeleccionarLetras={abrirDrawerLetras}
            />
          </section>

          <ProduccionOperadoresRendimientoSection
            title="Detalle de Producción por Usuario de Autorizaciones"
            usuarioColLabel="Autorizador"
            cerradosColLabel="Autorizados"
            operadores={data.operadores ?? []}
            loading={loading || refreshing}
            fechaInicio={fechaInicio}
            fechaFin={fechaFin}
            variant="autorizaciones"
          />
        </div>
      )}

      <LetrasSeleccionDrawer
        open={drawerLetras}
        catalogo={catalogoLetras}
        activas={borradorLetrasActivas}
        busqueda={busquedaLetrasDrawer}
        saving={guardandoLetras}
        onBusquedaChange={setBusquedaLetrasDrawer}
        onToggle={(letra, on) => {
          setBorradorLetrasActivas((prev) => {
            const next = new Set(prev);
            if (on) next.add(letra);
            else next.delete(letra);
            return next;
          });
        }}
        onActivarTodas={() => {
          setBorradorLetrasActivas(new Set(catalogoLetras.map((c) => c.letra)));
        }}
        onDesactivarTodas={() => setBorradorLetrasActivas(new Set())}
        onClose={() => setDrawerLetras(false)}
        onGuardar={() => void guardarSeleccionLetras()}
      />

      <Modal
        open={modalEdit}
        onClose={() => setModalEdit(false)}
        title="Editar metas del período"
        onSubmit={(e) => {
          e.preventDefault();
          void guardarMetas();
        }}
        saving={saving}
        submitLabel="Guardar metas"
      >
        <label className="block text-sm">
          Días trabajo presencial
          <input
            className={labelInput}
            value={form.dias_trabajo_presencial}
            onChange={(e) => setForm((f) => ({ ...f, dias_trabajo_presencial: e.target.value }))}
          />
        </label>
        <label className="mt-3 block text-sm">
          Cumplimiento mensual (meta)
          <input
            className={labelInput}
            value={form.cumplimiento_mensual_meta}
            onChange={(e) => setForm((f) => ({ ...f, cumplimiento_mensual_meta: e.target.value }))}
          />
        </label>
        <label className="mt-3 block text-sm">
          Meta tiempos gestión en sala (%)
          <input
            className={labelInput}
            value={form.meta_tiempos_gestion_sala_pct}
            onChange={(e) => setForm((f) => ({ ...f, meta_tiempos_gestion_sala_pct: e.target.value }))}
          />
        </label>
      </Modal>
    </div>
  );
}

function KpiCard({
  title,
  value,
  extra,
  tone,
}: {
  title: string;
  value: string;
  extra?: ReactNode;
  tone?: "ok" | "warn";
}) {
  return (
    <div
      className={`rounded-2xl border p-4 shadow-sm ${
        tone === "warn" ? "border-amber-200 bg-amber-50/50" : tone === "ok" ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200 bg-white"
      }`}
    >
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      {extra}
    </div>
  );
}

function Destacado({
  label,
  cell,
  suffix,
  highlight,
}: {
  label: string;
  cell: ProduccionAutValorDestacado | null;
  suffix?: string;
  highlight?: "ok" | "warn";
}) {
  return (
    <div
      className={`rounded-xl border px-3 py-2 ${
        highlight === "warn"
          ? "border-amber-200 bg-amber-50/60"
          : highlight === "ok"
            ? "border-emerald-200 bg-emerald-50/50"
            : "border-slate-100 bg-slate-50/80"
      }`}
    >
      <dt className="text-xs text-slate-500">
        {label}
        {cell?.override ? (
          <span className="ml-1 text-amber-600" title="Editado manualmente">
            ✎
          </span>
        ) : null}
      </dt>
      <dd className="mt-1 text-sm font-semibold text-slate-900">
        {cell?.valor ?? "—"}
        {suffix && cell?.valor != null ? suffix : ""}
      </dd>
    </div>
  );
}

function LetrasTable({
  rows,
  activasCount,
  totalLetras,
  onSeleccionarLetras,
}: {
  rows: ProduccionAutorizacionesResponse["letras_autorizaciones"];
  activasCount: number;
  totalLetras: number;
  onSeleccionarLetras: () => void;
}) {
  return (
    <div className="mt-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-700">Detalle letras autorizaciones</h3>
        <button
          type="button"
          onClick={onSeleccionarLetras}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Seleccionar letras ({activasCount} de {totalLetras || "—"})
        </button>
      </div>
      {!rows.length ? (
        <p className="text-sm text-slate-500">
          No hay letras activas con datos en el período. Use «Seleccionar letras» para incluir códigos del
          catálogo.
        </p>
      ) : (
        <DataTableBlock
          header={["Letra", "Entidad", "Cantidad", "Prom. min"]}
          body={rows.map((l) => [
            displayLetraProduccionAut(l.letra ?? "—"),
            l.significado_entidad ?? "—",
            String(l.cantidad_turnos),
            l.promedio_minutos_atencion != null ? String(l.promedio_minutos_atencion) : "—",
          ])}
        />
      )}
    </div>
  );
}

function LetrasSeleccionDrawer({
  open,
  catalogo,
  activas,
  busqueda,
  saving,
  onBusquedaChange,
  onToggle,
  onActivarTodas,
  onDesactivarTodas,
  onClose,
  onGuardar,
}: {
  open: boolean;
  catalogo: ProduccionAutCatalogoLetraRow[];
  activas: Set<string>;
  busqueda: string;
  saving: boolean;
  onBusquedaChange: (v: string) => void;
  onToggle: (letra: string, on: boolean) => void;
  onActivarTodas: () => void;
  onDesactivarTodas: () => void;
  onClose: () => void;
  onGuardar: () => void;
}) {
  const filtro = useMemo(() => normalizeSearchText(busqueda.trim()), [busqueda]);
  const listado = useMemo(() => {
    if (!filtro) return catalogo;
    return catalogo.filter(
      (c) =>
        normalizeSearchText(c.letra).includes(filtro) ||
        normalizeSearchText(c.entidad ?? "").includes(filtro) ||
        normalizeSearchText(displayLetraProduccionAut(c.letra)).includes(filtro),
    );
  }, [catalogo, filtro]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex justify-end">
      <button
        type="button"
        aria-label="Cerrar panel"
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <aside className="relative flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Letras en Producción Autorizaciones</h2>
            <p className="mt-1 text-xs text-slate-500">
              Catálogo global (EPS y prioridades). Solo las activas alimentan tablas y gráficas.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100">
            <X className="h-5 w-5 text-slate-500" />
          </button>
        </div>
        <div className="space-y-3 border-b border-slate-100 px-4 py-3">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => onBusquedaChange(e.target.value)}
              placeholder="Buscar letra o entidad…"
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onActivarTodas}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
            >
              Activar todas
            </button>
            <button
              type="button"
              onClick={onDesactivarTodas}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
            >
              Desactivar todas
            </button>
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {listado.map((c) => {
            const on = activas.has(c.letra);
            const switchId = `prod-aut-letra-${c.letra.replace(/[^a-zA-Z0-9]/g, "_")}`;
            return (
              <li
                key={c.letra}
                className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-slate-50"
              >
                <span className="inline-flex min-w-[3rem] justify-center rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800">
                  {displayLetraProduccionAut(c.letra)}
                </span>
                <span className="min-w-0 flex-1 text-sm text-slate-700" title={c.entidad ?? undefined}>
                  {c.entidad ?? "—"}
                  {c.origen === "prioridad" ? (
                    <span className="ml-1 text-[10px] font-medium uppercase text-slate-400">Prioridad</span>
                  ) : null}
                </span>
                <label htmlFor={switchId} className="relative inline-flex h-7 w-12 shrink-0 cursor-pointer">
                  <input
                    id={switchId}
                    type="checkbox"
                    role="switch"
                    className="peer sr-only"
                    checked={on}
                    onChange={(e) => onToggle(c.letra, e.target.checked)}
                  />
                  <span
                    className={`absolute inset-0 rounded-full transition-colors ${
                      on ? "bg-rose-600" : "bg-slate-200"
                    }`}
                  />
                  <span
                    className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
                      on ? "left-[calc(100%-1.625rem)]" : "left-0.5"
                    }`}
                  />
                </label>
              </li>
            );
          })}
          {!listado.length ? (
            <li className="px-2 py-6 text-center text-sm text-slate-500">Sin coincidencias.</li>
          ) : null}
        </ul>
        <div className="flex gap-2 border-t border-slate-100 px-4 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onGuardar}
            disabled={saving}
            className="flex-1 rounded-xl bg-rose-600 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
          >
            {saving ? "Guardando…" : "Guardar selección"}
          </button>
        </div>
      </aside>
    </div>
  );
}

function DataTableBlock({
  header,
  body,
  className,
  title,
}: {
  header: string[];
  body: ReactNode[][];
  className?: string;
  title?: string;
}) {
  return (
    <div className={className}>
      {title ? <h3 className="mb-2 text-sm font-semibold text-slate-700">{title}</h3> : null}
      <TableScroll>
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              {header.map((h) => (
                <th key={h} className="px-2 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((cells, ri) => (
              <tr key={ri} className="border-b border-slate-100">
                {cells.map((c, ci) => (
                  <td key={ci} className="px-2 py-2 text-slate-800">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </div>
  );
}

function TableScroll({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto">{children}</div>;
}