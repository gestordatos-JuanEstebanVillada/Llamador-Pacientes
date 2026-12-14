import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Eye, FileSpreadsheet, Search, X } from "lucide-react";
import { useOutletContext } from "react-router-dom";
import toast from "react-hot-toast";

import { api } from "../../../lib/api";
import { formatDigiturnoTimeBogota } from "../../../lib/dateBogota";
import { formatDurationSeconds } from "../../../lib/formatDuration";
import { buildVisiblePages } from "../../../lib/pagination";
import type { DigiturnoTrazabilidadPaciente, DigiturnoTrazabilidadResumen } from "../../../types";
import type { TrazabilidadOutletContext as Ctx } from "./TrazabilidadDigiturnoLayout";
import {
  downloadTrazabilidadPacientesListExcel,
  fetchAllTrazabilidadPacientes,
} from "../../../lib/trazabilidadPacientesExcel";
import { AdminLoader } from "../AdminLoader";
import { CustomSelect } from "../../ui/CustomSelect";
import { TrazabilidadPacienteDetalleModal } from "./TrazabilidadPacienteDetalleModal";

const ESTADO_OPCIONES = [
  { value: "TODOS", label: "Todos" },
  { value: "ATENDIDO_MEDICO", label: "Atendido" },
  { value: "PENDIENTE_MEDICO", label: "Pendiente médico" },
] as const;

const PAGE_SIZES = [25, 50, 100] as const;

function fmtHora(iso: string | null): string {
  return iso ? formatDigiturnoTimeBogota(iso) : "—";
}

function DemoraRecFact({ sec }: { sec: number | null }) {
  if (sec == null) return <span className="text-slate-400">—</span>;
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
      {formatDurationSeconds(sec)}
    </span>
  );
}

function DemoraFactMed({ sec, pendiente }: { sec: number | null; pendiente: boolean }) {
  if (pendiente || sec == null) return <span className="text-slate-400">—</span>;
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-md bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
      {formatDurationSeconds(sec)}
    </span>
  );
}

function EstadoBadge({ estado }: { estado: string }) {
  if (estado === "ATENDIDO_MEDICO") {
    return (
      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Atendido</span>
    );
  }
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Pendiente médico</span>
  );
}

export function TrazabilidadPacientesView() {
  const { token, fechaInicio, fechaFin, sedeId, refreshNonce } = useOutletContext<Ctx>();
  const [resumenMedicos, setResumenMedicos] = useState<DigiturnoTrazabilidadResumen | null>(null);
  const [pacientes, setPacientes] = useState<DigiturnoTrazabilidadPaciente[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [estadoFiltro, setEstadoFiltro] = useState<(typeof ESTADO_OPCIONES)[number]["value"]>("TODOS");
  const [medicoFiltro, setMedicoFiltro] = useState<number | "">("");
  const [searchInput, setSearchInput] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [modalTurnoId, setModalTurnoId] = useState<number | null>(null);
  const [modalFichas, setModalFichas] = useState<DigiturnoTrazabilidadPaciente[]>([]);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setSearchDebounced(searchInput.trim()), 350);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [fechaInicio, fechaFin, sedeId, estadoFiltro, medicoFiltro, searchDebounced, pageSize, refreshNonce]);

  const medicoOptions = useMemo(
    () =>
      (resumenMedicos?.por_medico ?? [])
        .filter((m) => m.medico_id != null)
        .map((m) => ({ id: m.medico_id as number, nombre: m.medico_nombre })),
    [resumenMedicos?.por_medico],
  );

  const medicoSelectOptions = useMemo(
    () => [
      { value: "", label: "Todos los médicos" },
      ...medicoOptions.map((m) => ({ value: m.id, label: m.nombre })),
    ],
    [medicoOptions],
  );

  const pageSizeOptions = useMemo(
    () => PAGE_SIZES.map((n) => ({ value: n, label: `${n} / pág.` })),
    [],
  );

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const common = {
        fechaInicio,
        fechaFin,
        sedeId: sedeId === "" ? undefined : sedeId,
      };
      const [res, pac] = await Promise.all([
        api.digiturno.trazabilidadResumen(token, common),
        api.digiturno.trazabilidadPacientes(token, {
          ...common,
          medicoId: medicoFiltro === "" ? undefined : medicoFiltro,
          estado: estadoFiltro,
          search: searchDebounced || undefined,
          page,
          pageSize,
        }),
      ]);
      setResumenMedicos(res);
      const rows = pac.items ?? pac.data;
      setPacientes(rows);
      setTotal(pac.total ?? pac.total_records);
      setTotalPages(pac.total_pages);
      setPage(pac.page);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al cargar pacientes");
    } finally {
      setLoading(false);
    }
  }, [
    token,
    fechaInicio,
    fechaFin,
    sedeId,
    medicoFiltro,
    estadoFiltro,
    searchDebounced,
    page,
    pageSize,
  ]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const visiblePages = useMemo(() => buildVisiblePages(page, totalPages), [page, totalPages]);
  const inicio = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const fin = Math.min(page * pageSize, total);

  const filtrosApi = useMemo(
    () => ({
      fechaInicio,
      fechaFin,
      sedeId: sedeId === "" ? undefined : sedeId,
      medicoId: medicoFiltro === "" ? undefined : medicoFiltro,
      estado: estadoFiltro,
      search: searchDebounced || undefined,
    }),
    [fechaInicio, fechaFin, sedeId, medicoFiltro, estadoFiltro, searchDebounced],
  );

  const abrirDetalle = useCallback(
    async (row: DigiturnoTrazabilidadPaciente) => {
      setModalTurnoId(row.turno_id);
      const ced = row.cedula.trim();
      if (!ced) {
        setModalFichas([row]);
        return;
      }
      try {
        const rows = await fetchAllTrazabilidadPacientes(token, {
          fechaInicio,
          fechaFin,
          sedeId: sedeId === "" ? undefined : sedeId,
          medicoId: medicoFiltro === "" ? undefined : medicoFiltro,
          estado: estadoFiltro,
          search: ced,
        });
        const same = rows.filter((r) => r.cedula.trim() === ced);
        setModalFichas(same.length > 0 ? same : [row]);
      } catch {
        const enPagina = pacientes.filter((p) => p.cedula.trim() === ced);
        setModalFichas(enPagina.length > 0 ? enPagina : [row]);
      }
    },
    [token, fechaInicio, fechaFin, sedeId, medicoFiltro, estadoFiltro, pacientes],
  );

  const exportarExcel = useCallback(async () => {
    setExporting(true);
    try {
      const rows = await fetchAllTrazabilidadPacientes(token, filtrosApi);
      if (rows.length === 0) {
        toast.error("No hay registros para exportar con los filtros actuales");
        return;
      }
      downloadTrazabilidadPacientesListExcel(rows, fechaInicio, fechaFin);
      toast.success(`Exportados ${rows.length.toLocaleString("es-CO")} registros`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo exportar a Excel");
    } finally {
      setExporting(false);
    }
  }, [token, filtrosApi, fechaInicio, fechaFin]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-slate-800">Trazabilidad por paciente</h2>
        <p className="mt-1 text-sm text-slate-500">
          Detalle paciente a paciente con tiempos entre recepción, facturación y llamado médico.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoComplete="off"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar por ficha (ej. S1), paciente o cédula..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-9 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
              />
              {searchInput.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  className="search-clear-btn"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <div className="md:col-span-4">
            <CustomSelect
              value={medicoFiltro}
              placeholder="Todos los médicos"
              searchable
              disabled={loading && medicoOptions.length === 0}
              options={medicoSelectOptions}
              onChange={(v) => setMedicoFiltro(v === "" ? "" : Number(v))}
            />
          </div>
          <div className="md:col-span-3">
            <div className="flex rounded-xl border border-slate-200 bg-slate-50/80 p-0.5" role="group" aria-label="Estado">
              {ESTADO_OPCIONES.map((op) => (
                <button
                  key={op.value}
                  type="button"
                  onClick={() => setEstadoFiltro(op.value)}
                  className={`min-w-0 flex-1 truncate rounded-lg px-2 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                    estadoFiltro === op.value
                      ? "bg-white text-rose-700 shadow-sm ring-1 ring-slate-200/80"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {op.label}
                </button>
              ))}
            </div>
          </div>
          <div className="md:col-span-1">
            <CustomSelect
              size="sm"
              value={pageSize}
              options={pageSizeOptions}
              onChange={(v) => setPageSize(Number(v))}
              aria-label="Filas por página"
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            disabled={exporting || loading}
            onClick={() => void exportarExcel()}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden />
            {exporting ? "Exportando…" : "Exportar Excel"}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-3 font-semibold">Ficha</th>
              <th className="px-3 py-3 font-semibold">Paciente</th>
              <th className="px-3 py-3 font-semibold">Cédula</th>
              <th className="px-3 py-3 font-semibold">Rec. → Fact.</th>
              <th className="px-3 py-3 font-semibold">Médico</th>
              <th className="px-3 py-3 font-semibold">Fact. → Médico</th>
              <th className="px-3 py-3 font-semibold">Total</th>
              <th className="px-3 py-3 font-semibold">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading && pacientes.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-0">
                  <AdminLoader variant="compact" mensaje="Cargando trazabilidad de pacientes..." subtitulo="" />
                </td>
              </tr>
            ) : pacientes.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                  Sin registros
                </td>
              </tr>
            ) : (
              pacientes.map((p) => {
                const pendienteMed = p.estado_trazabilidad === "PENDIENTE_MEDICO";
                return (
                  <tr key={p.turno_id} className="text-slate-700 align-top">
                    <td className="px-3 py-3 font-bold text-rose-600">{p.ficha}</td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => void abrirDetalle(p)}
                        className={
                          p.paciente_nombre?.trim()
                            ? "group flex cursor-pointer items-center gap-1.5 text-left font-semibold text-slate-800 hover:text-rose-600 hover:underline"
                            : "group flex cursor-pointer items-center gap-1.5 text-left text-slate-500 underline decoration-dotted hover:text-rose-600"
                        }
                      >
                        <span>{p.paciente_nombre?.trim() ? p.paciente_nombre : "Sin nombre registrado"}</span>
                        <Eye className="h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                      </button>
                      <div className="text-xs text-slate-500">{p.sede_nombre}</div>
                    </td>
                    <td className="px-3 py-3 tabular-nums whitespace-nowrap">{p.cedula}</td>
                    <td className="px-3 py-3">
                      <div className="text-xs font-medium whitespace-nowrap text-slate-700">
                        {fmtHora(p.hora_recepcion)} → {p.hora_facturacion ? fmtHora(p.hora_facturacion) : "Pendiente"}
                      </div>
                      <div className="mt-1">
                        <DemoraRecFact sec={p.demora_recepcion_facturacion_seg} />
                      </div>
                    </td>
                    <td className="px-3 py-3">{p.medico_nombre ?? "—"}</td>
                    <td className="px-3 py-3">
                      <div className="text-xs font-medium whitespace-nowrap text-slate-700">
                        {p.hora_facturacion ? fmtHora(p.hora_facturacion) : "—"} →{" "}
                        {p.hora_llamado_medico ? fmtHora(p.hora_llamado_medico) : "Pendiente"}
                      </div>
                      <div className="mt-1">
                        <DemoraFactMed sec={p.demora_facturacion_medico_seg} pendiente={pendienteMed} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-bold text-slate-900">
                      {formatDurationSeconds(p.tiempo_total_seg)}
                    </td>
                    <td className="px-3 py-3">
                      <EstadoBadge estado={p.estado_trazabilidad} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Mostrando {inicio.toLocaleString("es-CO")}–{fin.toLocaleString("es-CO")} de{" "}
          {total.toLocaleString("es-CO")} pacientes
        </p>
        <nav className="flex flex-wrap items-center justify-end gap-1" aria-label="Paginación">
          <PaginationBtn
            label="Primera página"
            disabled={page <= 1 || loading}
            onClick={() => setPage(1)}
          >
            «
          </PaginationBtn>
          <PaginationBtn
            label="Página anterior"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Anterior
          </PaginationBtn>
          {visiblePages.map((p, idx) =>
            p === "ellipsis" ? (
              <span key={`e-${idx}`} className="px-2 text-slate-400">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                disabled={loading}
                onClick={() => setPage(p)}
                className={`min-w-[2.25rem] rounded-lg px-2 py-1.5 text-sm font-semibold tabular-nums transition-colors ${
                  p === page
                    ? "bg-rose-600 text-white shadow-sm"
                    : "border border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
                aria-current={p === page ? "page" : undefined}
              >
                {p}
              </button>
            ),
          )}
          <PaginationBtn
            label="Página siguiente"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Siguiente
          </PaginationBtn>
          <PaginationBtn
            label="Última página"
            disabled={page >= totalPages || loading}
            onClick={() => setPage(totalPages)}
          >
            »
          </PaginationBtn>
        </nav>
      </div>

      <TrazabilidadPacienteDetalleModal
        open={modalTurnoId != null}
        initialTurnoId={modalTurnoId}
        fichasPaciente={modalFichas}
        onClose={() => {
          setModalTurnoId(null);
          setModalFichas([]);
        }}
      />
    </div>
  );
}

function PaginationBtn({
  children,
  disabled,
  onClick,
  label,
}: {
  children: ReactNode;
  disabled: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
    >
      {children}
    </button>
  );
}