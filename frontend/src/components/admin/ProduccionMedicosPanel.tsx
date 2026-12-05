import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BarChart3, Search, X } from "lucide-react";

import { api } from "../../lib/api";
import {
  formatLongDateFromIso,
  startOfMonthIsoBogota,
  threeMonthsAgoIsoBogota,
  todayIsoBogota,
} from "../../lib/dateBogota";
import { normalizeSearchText } from "../../lib/searchText";
import type { ProduccionDashboard } from "../../types";
import { SectionVisibilitySwitch } from "./SectionVisibilitySwitch";

const inputClass =
  "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#E11D48] focus:outline-none focus:ring-2 focus:ring-rose-100";

type Preset = "hoy" | "mes" | "tres_meses";

function SkeletonBlock({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-gray-200/80 ${className}`} />;
}

export function ProduccionMedicosPanel({ token }: { token: string }) {
  const [startDate, setStartDate] = useState(todayIsoBogota());
  const [endDate, setEndDate] = useState(todayIsoBogota());
  const [preset, setPreset] = useState<Preset>("hoy");
  const [data, setData] = useState<ProduccionDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mostrarProduccion, setMostrarProduccion] = useState(false);
  const [busqueda, setBusqueda] = useState("");

  const applyPreset = (p: Preset) => {
    const today = todayIsoBogota();
    setPreset(p);
    if (p === "hoy") {
      setStartDate(today);
      setEndDate(today);
    } else if (p === "mes") {
      setStartDate(startOfMonthIsoBogota());
      setEndDate(today);
    } else {
      setStartDate(threeMonthsAgoIsoBogota());
      setEndDate(today);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getProduccionDashboard(token, { startDate, endDate });
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error cargando producción");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [token, startDate, endDate]);

  useEffect(() => {
    void load();
  }, [load]);

  const medicosFiltrados = useMemo(() => {
    if (!data) return [];
    const q = normalizeSearchText(busqueda.trim());
    if (!q) return data.medicos;
    return data.medicos.filter((row) => normalizeSearchText(row.medico_nombre).includes(q));
  }, [data, busqueda]);

  const presetBtn = (id: Preset, label: string) => (
    <button
      type="button"
      onClick={() => applyPreset(id)}
      className={`rounded-lg px-3 py-1.5 text-sm border transition-colors ${
        preset === id
          ? "border-[#E11D48] bg-rose-50 text-[#E11D48] font-medium"
          : "border-slate-200 bg-white text-slate-600 hover:border-rose-200"
      }`}
    >
      {label}
    </button>
  );

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-rose-50 p-2.5 text-[#E11D48]">
            <BarChart3 className="h-5 w-5" aria-hidden />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-slate-800">Producción de Médicos</h3>
            <p className="mt-0.5 text-sm text-slate-500">
              Total de llamadas por rango (hora Colombia)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          {mostrarProduccion && (
            <div className="flex flex-wrap gap-2">
              {presetBtn("hoy", "Hoy")}
              {presetBtn("mes", "Este mes")}
              {presetBtn("tres_meses", "Últimos 3 meses")}
            </div>
          )}
          <SectionVisibilitySwitch
            id="switch-produccion-medicos"
            visible={mostrarProduccion}
            onChange={setMostrarProduccion}
          />
        </div>
      </div>

      <AnimatePresence initial={false}>
        {mostrarProduccion && (
          <motion.div
            key="produccion-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="mt-6">
              <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
                <label className="text-xs font-medium text-slate-600">
                  Fecha inicio
                  <input
                    type="date"
                    className={inputClass}
                    value={startDate}
                    onChange={(e) => {
                      setPreset("hoy");
                      setStartDate(e.target.value);
                    }}
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Fecha fin
                  <input
                    type="date"
                    className={inputClass}
                    value={endDate}
                    onChange={(e) => {
                      setPreset("hoy");
                      setEndDate(e.target.value);
                    }}
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Buscar médico
                  <span className="relative mt-1 block">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden
                    />
                    <input
                      type="search"
                      value={busqueda}
                      onChange={(e) => setBusqueda(e.target.value)}
                      placeholder="Buscar por nombre del médico..."
                      className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-9 text-sm focus:border-[#E11D48] focus:outline-none focus:ring-2 focus:ring-rose-100"
                    />
                    {busqueda.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setBusqueda("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                        aria-label="Limpiar búsqueda"
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </span>
                </label>
              </div>

              {data && !loading && (
                <p className="mb-4 text-xs text-slate-500">
                  Período: {formatLongDateFromIso(data.start_date)} —{" "}
                  {formatLongDateFromIso(data.end_date)} · {data.dias_en_rango} día(s) en el rango
                </p>
              )}

              {error && (
                <p className="mb-4 text-sm text-red-600">
                  {error}
                  <button type="button" onClick={() => void load()} className="ml-2 text-[#E11D48] underline">
                    Reintentar
                  </button>
                </p>
              )}

              {loading && (
                <div className="space-y-2">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <SkeletonBlock key={i} className="h-11" />
                  ))}
                </div>
              )}

              {!loading && data && (
                <motion.div layout className="overflow-x-auto rounded-xl border border-slate-100">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-3 text-left font-medium">Médico</th>
                        <th className="px-3 py-3 text-right font-medium">Total llamadas</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-800">
                      {medicosFiltrados.length === 0 ? (
                        <tr>
                          <td colSpan={2} className="px-3 py-8 text-center text-slate-500">
                            {busqueda.trim()
                              ? `No se encontraron médicos que coincidan con '${busqueda.trim()}'.`
                              : "No hay datos de médicos para este período."}
                          </td>
                        </tr>
                      ) : (
                        medicosFiltrados.map((row) => (
                          <tr
                            key={row.medico_id}
                            className="border-b border-slate-100 hover:bg-slate-50/80"
                          >
                            <td className="px-3 py-2.5">
                              <span className="font-semibold text-slate-800">{row.medico_nombre}</span>
                              {!row.activo && (
                                <span className="ml-2 text-xs text-slate-400">(inactivo)</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums font-bold text-[#E11D48]">
                              {row.total_llamadas}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </motion.div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}