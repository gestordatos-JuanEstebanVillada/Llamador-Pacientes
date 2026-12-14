import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { RefreshCw, Search, X } from "lucide-react";

import { AdminLoader } from "./AdminLoader";
import { api } from "../../lib/api";
import { normalizeSearchText } from "../../lib/searchText";
import type { AdminAgendaHoy, ConsultorioEnVivoRow } from "../../types";

type EstadoFiltroAgenda = "todas" | "pendientes" | "llamadas";

function estadoCitaLabel(citest: string): string {
  if (citest === "T") return "En turno";
  if (citest === "P") return "Pendiente";
  return citest || "—";
}

function formatHoraDisplay(hora: string): string {
  const m = hora.match(/^(\d{2}):(\d{2})/);
  if (!m) return hora;
  return `${m[1]}:${m[2]}`;
}

export function MedicoAgendaHoyAdminModal({
  open,
  token,
  row,
  salaNombre,
  onClose,
}: {
  open: boolean;
  token: string;
  row: ConsultorioEnVivoRow | null;
  salaNombre: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<AdminAgendaHoy | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [estadoFiltro, setEstadoFiltro] = useState<EstadoFiltroAgenda>("todas");
  const [busqueda, setBusqueda] = useState("");

  const load = useCallback(async () => {
    if (!row?.username) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.admin.getAgendaHoyMedico(token, row.username, row.consultorio_id);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar la agenda");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [token, row]);

  useEffect(() => {
    if (!open || !row?.username) return;
    setEstadoFiltro("todas");
    setBusqueda("");
    void load();
  }, [open, row, load]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const queryNorm = useMemo(() => normalizeSearchText(busqueda.trim()), [busqueda]);

  const citasFiltradas = useMemo(() => {
    if (!data) return [];
    return data.citas.filter((c) => {
      if (estadoFiltro === "pendientes" && c.llamado_hoy) return false;
      if (estadoFiltro === "llamadas" && !c.llamado_hoy) return false;
      if (!queryNorm) return true;
      const hay = normalizeSearchText([c.paciente, c.documento ?? ""].join(" "));
      return hay.includes(queryNorm);
    });
  }, [data, estadoFiltro, queryNorm]);

  if (!open || !row) return null;

  const consultorioLabel = row.descripcion?.trim()
    ? `Consultorio ${row.numero} — ${row.descripcion}`
    : `Consultorio ${row.numero}`;

  return createPortal(
    <div
      className="fixed inset-0 z-50 m-0 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-agenda-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="min-w-0">
            <h2 id="admin-agenda-title" className="text-lg font-semibold text-slate-800">
              Citas agendadas hoy
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {row.medico_nombre || "Médico"} · @{row.username} · {consultorioLabel}
              {salaNombre ? ` · ${salaNombre}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
              Actualizar
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-xl text-slate-400 hover:bg-slate-50 hover:text-slate-600"
              aria-label="Cerrar"
            >
              ×
            </button>
          </div>
        </div>

        <div className="shrink-0 space-y-4 border-b border-gray-100 px-5 py-4">
          <div className="flex flex-wrap gap-2">
            <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
              Total agendadas: {data?.total ?? (loading ? "…" : 0)}
            </span>
            <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              Llamadas / Atendidas: {data?.llamadas_o_atendidas ?? (loading ? "…" : 0)}
            </span>
            <span className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
              Pendientes: {data?.pendientes ?? (loading ? "…" : 0)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "todas" as const, label: "Todas" },
                  { id: "pendientes" as const, label: "Pendientes" },
                  { id: "llamadas" as const, label: "Llamadas" },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setEstadoFiltro(p.id)}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    estadoFiltro === p.id
                      ? "bg-rose-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <label className="relative block w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <input
                type="text"
                autoComplete="off"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar paciente o documento..."
                className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-9 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
              />
              {busqueda.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setBusqueda("")}
                  className="search-clear-btn"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </label>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {loading && !data && (
            <AdminLoader variant="compact" mensaje="Cargando citas agendadas hoy..." subtitulo="" />
          )}

          {error && (
            <div className="rounded-lg border border-rose-100 bg-rose-50/50 px-4 py-3 text-sm text-rose-800">
              {error}
            </div>
          )}

          {data && !loading && data.citas.length === 0 && (
            <p className="py-10 text-center text-sm text-slate-500">
              Este médico no tiene citas agendadas para hoy.
            </p>
          )}

          {data && data.citas.length > 0 && citasFiltradas.length === 0 && !loading && (
            <p className="py-10 text-center text-sm text-slate-500">
              No hay citas que coincidan con el filtro seleccionado.
            </p>
          )}

          {citasFiltradas.length > 0 && (
            <div className="max-h-[55vh] overflow-y-auto rounded-xl border border-gray-100">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-[1] bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-medium">Hora</th>
                    <th className="px-3 py-2.5 text-left font-medium">Paciente</th>
                    <th className="px-3 py-2.5 text-left font-medium">Documento</th>
                    <th className="px-3 py-2.5 text-left font-medium">EPS / Entidad</th>
                    <th className="px-3 py-2.5 text-left font-medium">Servicio / Especialidad</th>
                    <th className="px-3 py-2.5 text-left font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="text-slate-800">
                  {citasFiltradas.map((c, idx) => (
                    <tr
                      key={`${c.documento ?? idx}-${c.hora}-${idx}`}
                      className="border-t border-gray-100"
                    >
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                        {formatHoraDisplay(c.hora)}
                      </td>
                      <td className="px-3 py-2.5 font-medium">{c.paciente || "—"}</td>
                      <td className="px-3 py-2.5 text-slate-600">{c.documento || "—"}</td>
                      <td className="px-3 py-2.5 text-slate-600">{c.eps || "—"}</td>
                      <td className="px-3 py-2.5 text-slate-600">{c.servicio || "—"}</td>
                      <td className="px-3 py-2.5">
                        {c.llamado_hoy ? (
                          <span className="inline-flex flex-col gap-0.5">
                            <span className="inline-flex w-fit rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                              Llamado
                            </span>
                            {c.hora_llamado && (
                              <span className="text-[11px] text-slate-500">{c.hora_llamado}</span>
                            )}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                            {estadoCitaLabel(c.estado_cita)} · Pendiente llamado
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex shrink-0 justify-end border-t border-gray-100 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}