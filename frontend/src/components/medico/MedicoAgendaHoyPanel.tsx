import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, RefreshCw, Search, X } from "lucide-react";

import { AdminLoader } from "../admin/AdminLoader";
import { loadStoredAuthSession } from "../../constants/storage";
import { api } from "../../lib/api";
import { formatLongDateFromIso } from "../../lib/dateBogota";
import { normalizeSearchField } from "../../lib/searchText";
import type { CitasHoy } from "../../types";

function nombreCoincideBusquedaPaciente(nombre: string | null | undefined, rawQuery: string): boolean {
  const query = rawQuery.trim();
  if (!query) return true;
  const normNombre = normalizeSearchField(nombre ?? "");
  const tokens = normalizeSearchField(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.every((token) => normNombre.includes(token));
}

function estadoLabel(citest: string): string {
  if (citest === "T") return "En turno";
  if (citest === "P") return "Pendiente";
  return citest;
}

function resolveAuthToken(explicit: string | null | undefined): string | null {
  if (explicit) return explicit;
  return loadStoredAuthSession()?.token ?? null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

interface MedicoAgendaHoyPanelProps {
  token: string | null;
  username: string | null;
  /** Solo rol MEDICO puede consultar la agenda Oracle. */
  fetchEnabled: boolean;
  onSelectPatient?: (nombre: string) => void;
  refreshKey?: number;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}

export function MedicoAgendaHoyPanel({
  token,
  username,
  fetchEnabled,
  onSelectPatient,
  refreshKey = 0,
  expanded,
  onExpandedChange,
}: MedicoAgendaHoyPanelProps) {
  const [internalExpanded, setInternalExpanded] = useState(false);
  const isExpanded = expanded ?? internalExpanded;
  const setExpanded = (value: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof value === "function" ? value(isExpanded) : value;
    if (expanded !== undefined) onExpandedChange?.(next);
    else setInternalExpanded(next);
  };
  const [data, setData] = useState<CitasHoy | null>(null);
  const [loading, setLoading] = useState(fetchEnabled);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const tableScrollRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!fetchEnabled) {
      setLoading(false);
      setError(null);
      setData(null);
      return;
    }

    const authToken = resolveAuthToken(token);
    if (!authToken) {
      setLoading(false);
      setError("Sesión no disponible. Use Reintentar en un momento.");
      setData(null);
      return;
    }

    setLoading(true);
    setError(null);

    const run = async (bearer: string) => api.getMedicoCitasHoy(bearer);

    try {
      const res = await run(authToken);
      setData(res);
      setError(null);
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message : "No se pudo cargar la agenda";
      await sleep(600);
      const retryToken = resolveAuthToken(token);
      if (retryToken) {
        try {
          const resRetry = await run(retryToken);
          setData(resRetry);
          setError(null);
          return;
        } catch {
          /* segundo intento fallido → mostrar error del primero */
        }
      }
      setError(msg);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [token, username, fetchEnabled]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const totalCitas = data?.data.length ?? 0;
  const fechaLabel = data?.fecha ? formatLongDateFromIso(data.fecha) : "";

  const citasFiltradas = useMemo(() => {
    if (!data?.data.length) return [];
    return data.data.filter((row) => nombreCoincideBusquedaPaciente(row.nombre, searchQuery));
  }, [data, searchQuery]);

  const busquedaActiva = searchQuery.trim().length > 0;

  useEffect(() => {
    const el = tableScrollRef.current;
    if (el) el.scrollTop = 0;
  }, [searchQuery]);

  const badgeTotal =
    loading && !data ? "…" : fetchEnabled ? String(totalCitas) : "—";

  return (
    <section className="rounded-xl border border-gray-100 bg-white shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50/80 transition-colors"
        aria-expanded={isExpanded}
      >
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold text-slate-800">Citas agendadas hoy</h2>
          <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
            Total hoy: {badgeTotal}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void load();
            }}
            disabled={loading || !fetchEnabled}
            className="inline-flex items-center justify-center rounded-lg border border-gray-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            title="Actualizar agenda"
            aria-label="Actualizar agenda"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          </button>
          <ChevronDown
            className={`h-5 w-5 shrink-0 text-slate-500 transition-transform duration-200 ${
              isExpanded ? "rotate-180" : ""
            }`}
            aria-hidden
          />
        </div>
      </button>

      {isExpanded && (
        <div className="border-t border-gray-100 px-5 pb-5 pt-3">
          {!fetchEnabled && (
            <p className="py-4 text-center text-sm text-slate-500">
              La agenda del día está disponible solo para cuentas con rol médico.
            </p>
          )}

          {fetchEnabled && loading && !error && (
            <AdminLoader
              variant="compact"
              mensaje="Cargando citas agendadas hoy..."
              subtitulo="Consultando agenda médica del día..."
            />
          )}

          {fetchEnabled && error && (
            <div className="rounded-lg border border-rose-100 bg-rose-50/50 px-4 py-3 text-sm text-rose-800">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-2 text-sm font-medium text-rose-700 underline hover:text-rose-800"
              >
                Reintentar
              </button>
            </div>
          )}

          {fetchEnabled && data && !loading && !error && data.data.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-500">
              No tienes citas agendadas para hoy
            </p>
          )}

          {fetchEnabled && !loading && data && data.data.length > 0 && (
            <>
              {fechaLabel && <p className="text-xs text-gray-500 mb-3">{fechaLabel} · Colombia</p>}
              <div className="relative mb-3 w-full min-w-0">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setSearchQuery("");
                    }
                  }}
                  placeholder="Buscar paciente por nombre..."
                  autoComplete="off"
                  spellCheck={false}
                  className="h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-9 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
                  aria-label="Buscar paciente por nombre"
                />
                {busquedaActiva && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="search-clear-btn"
                    aria-label="Limpiar búsqueda"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
              <div
                ref={tableScrollRef}
                className="max-h-[520px] overflow-x-auto overflow-y-auto rounded-lg border border-gray-100"
              >
                {busquedaActiva && citasFiltradas.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
                    <p className="text-sm text-slate-600">
                      No se encontraron pacientes para &quot;{searchQuery.trim()}&quot;
                    </p>
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-100"
                    >
                      Limpiar búsqueda
                    </button>
                  </div>
                ) : (
                  <table className="w-full min-w-[280px] text-sm">
                    <thead className="sticky top-0 z-[1] bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5 text-left font-medium">Hora</th>
                        <th className="px-3 py-2.5 text-left font-medium">Paciente</th>
                        <th className="px-3 py-2.5 text-left font-medium">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-800">
                      {citasFiltradas.map((row, idx) => (
                        <tr key={`${row.citcar ?? idx}-${row.hora}-${idx}`} className="border-t border-gray-100">
                          <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{row.hora}</td>
                          <td className="px-3 py-2.5">
                            {onSelectPatient && row.nombre ? (
                              <button
                                type="button"
                                onClick={() => onSelectPatient(row.nombre)}
                                className="text-left font-medium text-rose-700 hover:text-rose-800 hover:underline focus:outline-none focus:ring-2 focus:ring-rose-100"
                                title="Usar este nombre para llamar"
                              >
                                {row.nombre}
                              </button>
                            ) : (
                              <span className="font-medium">{row.nombre || "—"}</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                              {estadoLabel(row.citest)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                {onSelectPatient && <span>Toque un nombre para copiarlo al campo de llamada.</span>}
                {busquedaActiva && citasFiltradas.length > 0 && (
                  <span className="font-medium text-slate-600">
                    {citasFiltradas.length} de {totalCitas} coincidencias
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}