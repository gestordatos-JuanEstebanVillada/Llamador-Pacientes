import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { useOutletContext } from "react-router-dom";
import toast from "react-hot-toast";

import { AdminLoader } from "../AdminLoader";
import { api } from "../../../lib/api";
import { formatDurationSeconds } from "../../../lib/formatDuration";
import type { DigiturnoTrazabilidadResumen } from "../../../types";
import type { TrazabilidadOutletContext as Ctx } from "./TrazabilidadDigiturnoLayout";

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{value}</p>
    </div>
  );
}

const MEDICOS_PER_PAGE = 10;

export function TrazabilidadResumenView() {
  const { token, fechaInicio, fechaFin, sedeId, refreshNonce, refreshForce } = useOutletContext<Ctx>();
  const [resumen, setResumen] = useState<DigiturnoTrazabilidadResumen | null>(null);
  const [loading, setLoading] = useState(false);
  const [tabResumen, setTabResumen] = useState<"dia" | "medico">("dia");
  const [medicoBusqueda, setMedicoBusqueda] = useState("");
  const [medicoPage, setMedicoPage] = useState(1);

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    void (async () => {
      try {
        const res = await api.digiturno.trazabilidadResumen(
          token,
          {
            fechaInicio,
            fechaFin,
            sedeId: sedeId === "" ? undefined : sedeId,
            refresh: refreshForce,
          },
          { signal: ac.signal },
        );
        if (ac.signal.aborted) return;
        setResumen(res);
      } catch (e) {
        if (ac.signal.aborted) return;
        toast.error(e instanceof Error ? e.message : "Error al cargar resumen");
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [token, fechaInicio, fechaFin, sedeId, refreshNonce, refreshForce]);

  const kpis = resumen?.kpis;
  const medicosFiltrados = useMemo(() => {
    const q = medicoBusqueda.trim().toLowerCase();
    const list = resumen?.por_medico ?? [];
    if (!q) return list;
    return list.filter(
      (m) =>
        m.medico_nombre.toLowerCase().includes(q) ||
        (m.usuario_username ?? "").toLowerCase().includes(q) ||
        (m.idemed ?? "").toLowerCase().includes(q),
    );
  }, [resumen?.por_medico, medicoBusqueda]);

  const totalMedicos = medicosFiltrados.length;
  const totalMedicoPages = Math.max(1, Math.ceil(totalMedicos / MEDICOS_PER_PAGE));
  const medicoPageSafe = Math.min(medicoPage, totalMedicoPages);
  const medicoRangeStart = totalMedicos === 0 ? 0 : (medicoPageSafe - 1) * MEDICOS_PER_PAGE + 1;
  const medicoRangeEnd = Math.min(medicoPageSafe * MEDICOS_PER_PAGE, totalMedicos);
  const medicosPaginados = medicosFiltrados.slice(
    (medicoPageSafe - 1) * MEDICOS_PER_PAGE,
    medicoPageSafe * MEDICOS_PER_PAGE,
  );

  useEffect(() => {
    setMedicoPage(1);
  }, [medicoBusqueda, fechaInicio, fechaFin, sedeId, refreshNonce, tabResumen]);

  useEffect(() => {
    setMedicoPage((p) => Math.min(p, totalMedicoPages));
  }, [totalMedicoPages]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-slate-800">Resumen y tiempos</h2>
        <p className="mt-1 text-sm text-slate-500">
          KPIs del período, promedios por día y espera por médico.
        </p>
      </div>

      {loading && !resumen ? (
        <AdminLoader mensaje="Cargando trazabilidad de pacientes..." />
      ) : null}

      {kpis && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Prom. Recepción → Facturación" value={formatDurationSeconds(kpis.promedio_recepcion_facturacion_seg)} />
          <KpiCard label="Prom. Facturación → Médico" value={formatDurationSeconds(kpis.promedio_facturacion_medico_seg)} />
          <KpiCard label="Tiempo total prom." value={formatDurationSeconds(kpis.promedio_total_seg)} />
          <KpiCard
            label="Pacientes trazados"
            value={`${kpis.total_llamados_medico} / ${kpis.total_fichas_emitidas}`}
          />
        </div>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTabResumen("dia")}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              tabResumen === "dia" ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200/80"
            }`}
          >
            Promedio por día
          </button>
          <button
            type="button"
            onClick={() => setTabResumen("medico")}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              tabResumen === "medico" ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200/80"
            }`}
          >
            Espera por médico
          </button>
        </div>

        {tabResumen === "dia" ? (
          <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Fecha</th>
                  <th className="px-4 py-3 font-semibold">Pacientes</th>
                  <th className="px-4 py-3 font-semibold">Rec. → Fact.</th>
                  <th className="px-4 py-3 font-semibold">Fact. → Médico</th>
                  <th className="px-4 py-3 font-semibold">Total prom.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(resumen?.por_dia ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      Sin datos
                    </td>
                  </tr>
                ) : (
                  resumen?.por_dia.map((r) => (
                    <tr key={r.fecha} className="text-slate-700">
                      <td className="px-4 py-3 font-medium">{r.fecha}</td>
                      <td className="px-4 py-3 tabular-nums">{r.pacientes}</td>
                      <td className="px-4 py-3">{formatDurationSeconds(r.promedio_recepcion_facturacion_seg)}</td>
                      <td className="px-4 py-3">{formatDurationSeconds(r.promedio_facturacion_medico_seg)}</td>
                      <td className="px-4 py-3">{formatDurationSeconds(r.promedio_total_seg)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoComplete="off"
                value={medicoBusqueda}
                onChange={(e) => setMedicoBusqueda(e.target.value)}
                placeholder="Buscar médico, usuario o IDEMED..."
                className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-9 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
              />
              {medicoBusqueda.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMedicoBusqueda("")}
                  className="search-clear-btn"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Médico</th>
                      <th className="px-4 py-3 font-semibold">Usuario / IDEMED</th>
                      <th className="px-4 py-3 font-semibold">Sede</th>
                      <th className="px-4 py-3 font-semibold">Pacientes</th>
                      <th className="px-4 py-3 font-semibold">Prom. Fact. → Médico</th>
                      <th className="px-4 py-3 font-semibold">Mín</th>
                      <th className="px-4 py-3 font-semibold">Máx</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {totalMedicos === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                          Sin datos
                        </td>
                      </tr>
                    ) : (
                      medicosPaginados.map((m) => (
                        <tr key={`${m.medico_id}-${m.medico_nombre}`} className="text-slate-700">
                          <td className="px-4 py-3 font-medium">{m.medico_nombre}</td>
                          <td className="px-4 py-3 text-xs">
                            {m.usuario_username ? `@${m.usuario_username}` : "—"}
                            {m.idemed ? ` · ${m.idemed}` : ""}
                          </td>
                          <td className="px-4 py-3">{m.sede_nombre ?? "—"}</td>
                          <td className="px-4 py-3 tabular-nums">{m.pacientes_llamados}</td>
                          <td className="px-4 py-3 font-semibold text-rose-600">
                            {formatDurationSeconds(m.promedio_espera_fact_medico_seg)}
                          </td>
                          <td className="px-4 py-3">{formatDurationSeconds(m.min_espera_fact_medico_seg)}</td>
                          <td className="px-4 py-3">{formatDurationSeconds(m.max_espera_fact_medico_seg)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {totalMedicos > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
                  <p>
                    Mostrando {medicoRangeStart}–{medicoRangeEnd} de {totalMedicos}
                  </p>
                  <nav className="flex items-center gap-2" aria-label="Paginación espera por médico">
                    <button
                      type="button"
                      disabled={medicoPageSafe <= 1}
                      onClick={() => setMedicoPage((p) => Math.max(1, p - 1))}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Anterior
                    </button>
                    <span className="min-w-[2.75rem] text-center text-xs font-semibold tabular-nums text-slate-700">
                      {medicoPageSafe} / {totalMedicoPages}
                    </span>
                    <button
                      type="button"
                      disabled={medicoPageSafe >= totalMedicoPages}
                      onClick={() => setMedicoPage((p) => Math.min(totalMedicoPages, p + 1))}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Siguiente
                    </button>
                  </nav>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}