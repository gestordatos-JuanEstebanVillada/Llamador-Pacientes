import { FormEvent, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";

import { CustomSelect } from "../../ui/CustomSelect";
import { TrazabilidadDigiturnoLayout } from "./TrazabilidadDigiturnoLayout";
import { ProduccionFacturacionView } from "./ProduccionFacturacionView";
import { ProduccionAutorizacionesView } from "./ProduccionAutorizacionesView";
import { PromedioEspecialidadView } from "./PromedioEspecialidadView";
import { MonitoreoView } from "./MonitoreoView";
import { TrazabilidadPacientesView } from "./TrazabilidadPacientesView";
import { TrazabilidadResumenView } from "./TrazabilidadResumenView";
import { Pencil, Plus, Search, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";

import { ApiHttpError } from "../../../lib/api";

import { AdminLoader } from "../AdminLoader";
import { Modal } from "../Modal";
import { ToggleSwitch } from "../ToggleSwitch";
import { ResumenGestionVentanillas } from "./ResumenGestionVentanillas";
import { LlamadoAutomaticoVentanillaModal } from "./LlamadoAutomaticoVentanillaModal";
import { salaKeyFor } from "./salaListaColapsable";
import { VentanillaLetraAsignacionPanel } from "./VentanillaLetraAsignacionPanel";
import { RecepcionLetraAsignacionPanel } from "./RecepcionLetraAsignacionPanel";
import { RecepcionUsuariosGestionPanel } from "./RecepcionUsuariosGestionPanel";
import { api } from "../../../lib/api";
import { formatHoraAmPm, todayIsoBogota } from "../../../lib/dateBogota";
import { buildVisiblePages } from "../../../lib/pagination";
import type {
  DigiturnoEstadisticas,
  DigiturnoEstadisticasArea,
  DigiturnoLetra,
  DigiturnoPrioridad,
  DigiturnoVentanilla,
  Sala,
  Sede,
} from "../../../types";

const inputClass = () =>
  "mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100";

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function matchesLetraSearch(item: DigiturnoLetra, queryNorm: string): boolean {
  if (!queryNorm) return true;
  return (
    normalizeSearchText(item.letra).includes(queryNorm) ||
    normalizeSearchText(item.nombre_eps).includes(queryNorm)
  );
}

function matchesPrioridadSearch(item: DigiturnoPrioridad, queryNorm: string): boolean {
  if (!queryNorm) return true;
  return normalizeSearchText(item.nombre).includes(queryNorm);
}

function KpiCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{value}</p>
    </div>
  );
}

const ITEMS_POR_TARJETA = 5;

function PaginacionTarjeta({
  totalItems,
  pageSize,
  currentPage,
  onPageChange,
}: {
  totalItems: number;
  pageSize: number;
  currentPage: number;
  onPageChange: (page: number) => void;
}) {
  if (totalItems === 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const start = (safePage - 1) * pageSize;
  const end = Math.min(start + pageSize, totalItems);

  return (
    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 px-4 pb-3 pt-2.5 text-xs text-slate-500">
      <p className="min-w-0 shrink truncate">
        Mostrando {start + 1}–{end} de {totalItems}
      </p>
      <nav className="flex shrink-0 items-center gap-1" aria-label="Paginación de tarjeta">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Anterior
        </button>
        <span className="min-w-[2.75rem] px-1 text-center text-xs font-semibold tabular-nums text-slate-700">
          {safePage} / {totalPages}
        </span>
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Siguiente
        </button>
      </nav>
    </div>
  );
}

function HoraAmPmCell({ horaRaw }: { horaRaw: number | string }) {
  const formatted = formatHoraAmPm(horaRaw);
  const isPm = formatted.endsWith("PM");
  const timePart = formatted.replace(/ (AM|PM)$/, "");
  return (
    <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm">
      <span className="font-semibold tabular-nums text-slate-800">{timePart}</span>
      <span
        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
          isPm
            ? "border-indigo-200 bg-indigo-50 text-indigo-700"
            : "border-amber-200 bg-amber-50 text-amber-700"
        }`}
      >
        {isPm ? "PM" : "AM"}
      </span>
    </span>
  );
}

function SimpleTable({
  headers,
  rows,
  pagination,
  columnClassNames,
  headerClassNames,
}: {
  headers: string[];
  rows: (string | number | ReactNode)[][];
  pagination?: {
    currentPage: number;
    onPageChange: (page: number) => void;
    pageSize?: number;
  };
  columnClassNames?: string[];
  headerClassNames?: string[];
}) {
  const pageSize = pagination?.pageSize ?? ITEMS_POR_TARJETA;
  const totalItems = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = pagination ? Math.min(pagination.currentPage, totalPages) : 1;
  const start = pagination ? (safePage - 1) * pageSize : 0;
  const rowsVisible = pagination ? rows.slice(start, start + pageSize) : rows;

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            {headers.map((h, hi) => (
              <th
                key={h}
                className={`px-4 py-3 font-semibold ${headerClassNames?.[hi] ?? ""}`.trim()}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {totalItems === 0 ? (
            <tr>
              <td colSpan={headers.length} className="px-4 py-6 text-center text-slate-500">
                Sin datos
              </td>
            </tr>
          ) : (
            rowsVisible.map((row, idx) => (
              <tr key={`${start}-${idx}`} className="text-slate-700">
                {row.map((cell, cidx) => (
                  <td
                    key={cidx}
                    className={`px-4 py-3 ${columnClassNames?.[cidx] ?? ""}`.trim()}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
      </div>
      {pagination ? (
        <PaginacionTarjeta
          totalItems={totalItems}
          pageSize={pageSize}
          currentPage={pagination.currentPage}
          onPageChange={pagination.onPageChange}
        />
      ) : null}
    </div>
  );
}

export function DigiturnoAdminRoutes({
  token,
  sedes,
  salas,
  isAdmin,
  canAccessModule,
}: {
  token: string;
  sedes: Sede[];
  salas: Sala[];
  isAdmin: boolean;
  canAccessModule: (moduloKey: string) => boolean;
}) {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="estadisticas" replace />} />
      <Route path="estadisticas" element={<EstadisticasPanel token={token} sedes={sedes} salas={salas} />} />
      <Route
        path="trazabilidad"
        element={
          canAccessModule("trazabilidad") ||
          canAccessModule("trazabilidad-resumen") ||
          canAccessModule("trazabilidad-pacientes") ? (
            <TrazabilidadDigiturnoLayout token={token} sedes={sedes} />
          ) : (
            <Navigate to="/admin/digiturno/estadisticas" replace />
          )
        }
      >
        <Route index element={<Navigate to="resumen" replace />} />
        <Route path="resumen" element={<TrazabilidadResumenView />} />
        <Route path="pacientes" element={<TrazabilidadPacientesView />} />
      </Route>
      <Route
        path="monitoreo"
        element={
          canAccessModule("monitoreo") ? (
            <MonitoreoView token={token} />
          ) : (
            <Navigate to="/admin/digiturno/estadisticas" replace />
          )
        }
      />
      <Route
        path="produccion-facturacion"
        element={
          canAccessModule("produccion-facturacion") ? (
            <ProduccionFacturacionView token={token} sedes={sedes} salas={salas} />
          ) : (
            <Navigate to="/admin/digiturno/estadisticas" replace />
          )
        }
      />
      <Route
        path="produccion-autorizaciones"
        element={
          canAccessModule("produccion-autorizaciones") ? (
            <ProduccionAutorizacionesView token={token} />
          ) : (
            <Navigate to="/admin/digiturno/estadisticas" replace />
          )
        }
      />
      <Route
        path="promedio-especialidad"
        element={
          canAccessModule("promedio-especialidad") ? (
            <PromedioEspecialidadView token={token} sedes={sedes} />
          ) : (
            <Navigate to="/admin/digiturno/estadisticas" replace />
          )
        }
      />
      <Route path="prioridades" element={<PrioridadesPanel token={token} />} />
      <Route path="letras" element={<LetrasPanel token={token} />} />
      <Route
        path="ventanillas"
        element={<VentanillasPanel token={token} sedes={sedes} salas={salas} isAdmin={isAdmin} />}
      />
      <Route
        path="ventanillas/asignacion"
        element={<VentanillaLetraAsignacionPanel token={token} sedes={sedes} salas={salas} />}
      />
      <Route
        path="recepcion"
        element={<Navigate to="/admin/digiturno/recepcion/asignacion" replace />}
      />
      <Route
        path="recepcion/asignacion"
        element={<RecepcionLetraAsignacionPanel token={token} sedes={sedes} salas={salas} />}
      />
      <Route
        path="recepcion/usuarios"
        element={<RecepcionUsuariosGestionPanel token={token} />}
      />
    </Routes>
  );
}

function EstadisticasPanel({ token, sedes, salas }: { token: string; sedes: Sede[]; salas: Sala[] }) {
  const [fechaInicio, setFechaInicio] = useState(todayIsoBogota());
  const [fechaFin, setFechaFin] = useState(todayIsoBogota());
  const [sedeId, setSedeId] = useState<number | "">("");
  const [salaId, setSalaId] = useState<number | "">("");
  const [letraId, setLetraId] = useState<number | "">("");
  const [area, setArea] = useState<DigiturnoEstadisticasArea>("todos");
  const [letras, setLetras] = useState<DigiturnoLetra[]>([]);
  const [data, setData] = useState<DigiturnoEstadisticas | null>(null);
  const [loading, setLoading] = useState(false);
  const [paginaEps, setPaginaEps] = useState(1);
  const [paginaPrioridad, setPaginaPrioridad] = useState(1);
  const [paginaVentanilla, setPaginaVentanilla] = useState(1);
  const [paginaHora, setPaginaHora] = useState(1);

  const resetPaginasTarjetas = useCallback(() => {
    setPaginaEps(1);
    setPaginaPrioridad(1);
    setPaginaVentanilla(1);
    setPaginaHora(1);
  }, []);

  const salasFiltradas = useMemo(
    () => (sedeId === "" ? salas : salas.filter((s) => s.sede_id === sedeId)),
    [salas, sedeId],
  );

  useEffect(() => {
    void api.digiturno.listLetras(token, { soloActivas: false }).then(setLetras);
  }, [token]);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.digiturno.estadisticas(token, {
        fechaInicio,
        fechaFin,
        sedeId: sedeId === "" ? undefined : sedeId,
        salaId: salaId === "" ? undefined : salaId,
        letraId: letraId === "" ? undefined : letraId,
        area,
      });
      setData(res);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al cargar estadísticas");
    } finally {
      setLoading(false);
    }
  }, [token, fechaInicio, fechaFin, sedeId, salaId, letraId, area]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    resetPaginasTarjetas();
  }, [fechaInicio, fechaFin, sedeId, salaId, letraId, area, resetPaginasTarjetas]);

  useEffect(() => {
    if (!data) return;
    const clamp = (len: number, setPage: (fn: (p: number) => number) => void) => {
      const totalPages = Math.max(1, Math.ceil(len / ITEMS_POR_TARJETA));
      setPage((p) => Math.min(p, totalPages));
    };
    clamp(data.por_letra.length, setPaginaEps);
    clamp(data.por_prioridad.length, setPaginaPrioridad);
    clamp(data.por_ventanilla.length, setPaginaVentanilla);
    clamp(data.por_hora.length, setPaginaHora);
  }, [data]);

  const fmtMin = (v: number | null | undefined) =>
    v == null ? "—" : `${v.toFixed(1)} min`;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-slate-800">Estadísticas y Tiempos</h2>
        <p className="mt-1 text-sm text-slate-500">Seguimiento operativo de Digiturno.</p>
      </div>

      <div className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm md:grid-cols-2 lg:grid-cols-6">
        <label className="text-sm text-slate-600">
          Área operativa
          <CustomSelect
            className="mt-1"
            value={area}
            options={[
              { value: "todos", label: "Todos" },
              { value: "facturacion", label: "Solo Facturación" },
              { value: "autorizaciones", label: "Solo Autorizaciones" },
            ]}
            onChange={(v) => setArea(v as DigiturnoEstadisticasArea)}
          />
        </label>
        <label className="text-sm text-slate-600">
          Fecha inicio
          <input type="date" className={inputClass()} value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} />
        </label>
        <label className="text-sm text-slate-600">
          Fecha fin
          <input type="date" className={inputClass()} value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} />
        </label>
        <label className="text-sm text-slate-600">
          Sede
          <CustomSelect
            className="mt-1"
            value={sedeId}
            placeholder="Todas"
            options={[
              { value: "", label: "Todas" },
              ...sedes.map((s) => ({ value: s.id, label: s.nombre })),
            ]}
            onChange={(v) => setSedeId(v === "" ? "" : Number(v))}
          />
        </label>
        <label className="text-sm text-slate-600">
          Sala / Piso
          <CustomSelect
            className="mt-1"
            value={salaId}
            placeholder="Todas"
            options={[
              { value: "", label: "Todas" },
              ...salasFiltradas.map((s) => ({ value: s.id, label: s.nombre })),
            ]}
            onChange={(v) => setSalaId(v === "" ? "" : Number(v))}
          />
        </label>
        <label className="text-sm text-slate-600">
          EPS / Letra
          <CustomSelect
            className="mt-1"
            value={letraId}
            placeholder="Todas"
            searchable
            options={[
              { value: "", label: "Todas" },
              ...letras.map((l) => ({
                value: l.id,
                label: `${l.letra} — ${l.nombre_eps}`,
              })),
            ]}
            onChange={(v) => setLetraId(v === "" ? "" : Number(v))}
          />
        </label>
      </div>

      <button
        type="button"
        onClick={() => {
          resetPaginasTarjetas();
          void cargar();
        }}
        disabled={loading}
        className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60"
      >
        Actualizar
      </button>

      {loading && !data && (
        <AdminLoader mensaje="Cargando estadísticas y tiempos..." />
      )}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <KpiCard label="Fichas emitidas" value={data.total_emitidos} />
            <KpiCard label="Facturadas" value={data.total_facturados} />
            <KpiCard label="Atendidas médico" value={data.total_medico} />
            <KpiCard label="No presentados" value={data.total_no_presentado} />
            <KpiCard label="Anulados" value={data.total_anulados} />
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <KpiCard label="Recepción → llamado ventanilla" value={fmtMin(data.promedio_espera_recepcion_a_llamado_min)} />
            {(area === "todos" || area === "facturacion") && (
              <KpiCard label="Tiempo promedio Facturación" value={fmtMin(data.promedio_atencion_facturacion_min)} />
            )}
            {(area === "todos" || area === "autorizaciones") && (
              <KpiCard
                label="Tiempo promedio Autorizaciones"
                value={fmtMin(data.promedio_atencion_autorizaciones_min ?? null)}
              />
            )}
            <KpiCard label="Fin ventanilla → llamado médico" value={fmtMin(data.promedio_espera_fact_a_medico_min)} />
            <KpiCard label="Ciclo total paciente" value={fmtMin(data.promedio_ciclo_total_min)} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <SimpleTable
              headers={["EPS / Letra", "Servicio", "Total"]}
              rows={data.por_letra.map((r) => [r.etiqueta ?? "", r.detalle ?? "", r.total ?? 0])}
              pagination={{ currentPage: paginaEps, onPageChange: setPaginaEps }}
            />
            <SimpleTable
              headers={["Prioridad", "Total"]}
              rows={data.por_prioridad.map((r) => [r.etiqueta ?? "", r.total ?? 0])}
              pagination={{ currentPage: paginaPrioridad, onPageChange: setPaginaPrioridad }}
            />
            <SimpleTable
              headers={["VENTANILLA", "SEDE", "SALA / PISO", "TOTAL"]}
              headerClassNames={["", "", "", "text-right"]}
              columnClassNames={[
                "text-xs font-semibold text-slate-800 sm:text-sm",
                "text-xs text-slate-600 sm:text-sm",
                "text-xs text-slate-600 sm:text-sm",
                "text-right text-xs font-semibold tabular-nums text-slate-900 sm:text-sm",
              ]}
              rows={data.por_ventanilla.map((r) => [
                r.ventanilla ?? r.etiqueta ?? "—",
                r.sede ?? "—",
                r.sala ?? "—",
                r.total ?? 0,
              ])}
              pagination={{ currentPage: paginaVentanilla, onPageChange: setPaginaVentanilla }}
            />
            <SimpleTable
              headers={["HORA DEL DÍA", "FICHAS"]}
              headerClassNames={["", "text-right"]}
              columnClassNames={["", "text-right text-xs font-semibold tabular-nums text-slate-900 sm:text-sm"]}
              rows={data.por_hora.map((r) => [
                <HoraAmPmCell key={String(r.hora ?? r.etiqueta)} horaRaw={r.hora ?? r.etiqueta ?? ""} />,
                r.total ?? 0,
              ])}
              pagination={{ currentPage: paginaHora, onPageChange: setPaginaHora }}
            />
          </div>
        </>
      )}
    </div>
  );
}

const PRIORIDADES_PAGE_SIZE = 15;

function PrioridadesPanel({ token }: { token: string }) {
  const [items, setItems] = useState<DigiturnoPrioridad[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DigiturnoPrioridad | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [edit, setEdit] = useState<DigiturnoPrioridad | null>(null);
  const [nombre, setNombre] = useState("");
  const [nivel, setNivel] = useState(99);
  const [activo, setActivo] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const queryNorm = useMemo(() => normalizeSearchText(busqueda), [busqueda]);
  const itemsFiltrados = useMemo(
    () => items.filter((p) => matchesPrioridadSearch(p, queryNorm)),
    [items, queryNorm],
  );

  const totalItems = itemsFiltrados.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PRIORIDADES_PAGE_SIZE));
  const pageSafe = Math.min(currentPage, totalPages);
  const itemsPaginados = useMemo(
    () =>
      itemsFiltrados.slice(
        (pageSafe - 1) * PRIORIDADES_PAGE_SIZE,
        pageSafe * PRIORIDADES_PAGE_SIZE,
      ),
    [itemsFiltrados, pageSafe],
  );
  const visiblePages = useMemo(
    () => buildVisiblePages(pageSafe, totalPages),
    [pageSafe, totalPages],
  );
  const rangoInicio = totalItems === 0 ? 0 : (pageSafe - 1) * PRIORIDADES_PAGE_SIZE + 1;
  const rangoFin = totalItems === 0 ? 0 : Math.min(pageSafe * PRIORIDADES_PAGE_SIZE, totalItems);

  useEffect(() => {
    setCurrentPage(1);
  }, [queryNorm]);

  useEffect(() => {
    setCurrentPage((p) => Math.min(p, totalPages));
  }, [totalPages]);

  const reload = useCallback(async () => {
    setListLoading(true);
    try {
      const rows = await api.digiturno.listPrioridades(token, false);
      setItems(rows);
    } finally {
      setListLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const openEdit = (row: DigiturnoPrioridad) => {
    setEdit(row);
    setNombre(row.nombre);
    setNivel(row.nivel_prioridad);
    setActivo(row.activo);
    setOpen(true);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const body = { nombre, nivel_prioridad: nivel, activo };
      if (edit) await api.digiturno.updatePrioridad(token, edit.id, body);
      else await api.digiturno.createPrioridad(token, body);
      setOpen(false);
      toast.success("Guardado");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.digiturno.deletePrioridad(token, deleteTarget.id);
      toast.success(`Prioridad «${deleteTarget.nombre}» eliminada`);
      setDeleteTarget(null);
      await reload();
    } catch (err) {
      const msg =
        err instanceof ApiHttpError
          ? err.message
          : err instanceof Error
            ? err.message
            : "No se pudo eliminar";
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-slate-800">Prioridades</h2>
        <p className="mt-1 text-sm text-slate-500">Menor nivel = mayor prioridad en cola.</p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block min-w-0 flex-1 sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <input
            type="text"
            autoComplete="off"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar prioridad por nombre..."
            className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-9 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
          />
          {busqueda.length > 0 && (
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
        <button
          type="button"
          onClick={() => {
            setEdit(null);
            setNombre("");
            setNivel(99);
            setActivo(true);
            setOpen(true);
          }}
          className="shrink-0 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"
        >
          Nueva prioridad
        </button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="min-w-[12rem] px-6 py-3.5 font-semibold">Nombre</th>
                <th className="w-24 px-6 py-3.5 font-semibold">Nivel</th>
                <th className="w-28 px-6 py-3.5 font-semibold">Estado</th>
                <th className="w-28 px-6 py-3.5 text-right font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {listLoading ? (
                <tr>
                  <td colSpan={4} className="p-0">
                    <AdminLoader
                      variant="compact"
                      mensaje="Cargando prioridades de atención..."
                      subtitulo=""
                    />
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-6 text-center text-slate-500">
                    Sin datos
                  </td>
                </tr>
              ) : itemsFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-6 text-center text-slate-500">
                    No se encontraron prioridades que coincidan con &apos;{busqueda}&apos;.
                  </td>
                </tr>
              ) : (
                itemsPaginados.map((p) => (
                  <tr key={p.id} className="text-slate-700">
                    <td className="px-6 py-3.5 font-medium">{p.nombre}</td>
                    <td className="px-6 py-3.5 tabular-nums">{p.nivel_prioridad}</td>
                    <td className="px-6 py-3.5">
                      {p.activo ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                          Activo
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          Inactivo
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-rose-600"
                          aria-label={`Editar prioridad ${p.nombre}`}
                        >
                          <Pencil className="h-4 w-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Eliminar prioridad ${p.nombre}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col items-center justify-between gap-3 rounded-b-2xl border-t border-slate-100 bg-white px-6 py-3.5 sm:flex-row">
          <p className="text-xs text-slate-500">
            {totalItems === 0
              ? "0 prioridades"
              : `Mostrando ${rangoInicio}–${rangoFin} de ${totalItems} prioridades`}
          </p>
          <nav className="flex flex-wrap items-center justify-end gap-1" aria-label="Paginación prioridades">
            <button
              type="button"
              aria-label="Página anterior"
              disabled={pageSafe <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Anterior
            </button>
            {visiblePages.map((p, idx) =>
              p === "ellipsis" ? (
                <span key={`e-${idx}`} className="px-2 text-slate-400">
                  …
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCurrentPage(p)}
                  className={`min-w-[2.25rem] rounded-lg px-2 py-1.5 text-sm font-semibold tabular-nums transition-colors ${
                    p === pageSafe
                      ? "bg-rose-600 text-white shadow-sm"
                      : "border border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                  aria-current={p === pageSafe ? "page" : undefined}
                >
                  {p}
                </button>
              ),
            )}
            <button
              type="button"
              aria-label="Página siguiente"
              disabled={pageSafe >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Siguiente
            </button>
          </nav>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {itemsFiltrados
          .filter((p) => p.activo)
          .map((p) => (
            <span
              key={p.id}
              className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <span className="font-semibold text-slate-900">{p.nombre}</span>
              <span className="ml-2 text-xs text-slate-500">nivel {p.nivel_prioridad}</span>
            </span>
          ))}
      </div>
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-slate-900">
              ¿Eliminar la prioridad «{deleteTarget.nombre}»?
            </h3>
            <p className="mt-3 text-sm text-slate-500">
              Solo se puede eliminar si no hay turnos históricos asociados; de lo contrario, desactívala.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-gray-200 px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? "Eliminando…" : "Eliminar"}
              </button>
            </div>
          </div>
        </div>
      )}
      <Modal open={open} title={edit ? "Editar prioridad" : "Nueva prioridad"} onClose={() => setOpen(false)} onSubmit={onSubmit}>
        <label className="text-sm text-slate-600">
          Nombre
          <input className={inputClass()} value={nombre} onChange={(e) => setNombre(e.target.value)} required />
        </label>
        <label className="text-sm text-slate-600">
          Nivel de prioridad
          <input type="number" className={inputClass()} value={nivel} onChange={(e) => setNivel(Number(e.target.value))} min={1} max={999} required />
        </label>
        <ToggleSwitch checked={activo} onChange={setActivo} label="Activo" />
      </Modal>
    </div>
  );
}

const LETRAS_PAGE_SIZE = 15;

function LetrasPanel({ token }: { token: string }) {
  const [items, setItems] = useState<DigiturnoLetra[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DigiturnoLetra | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [edit, setEdit] = useState<DigiturnoLetra | null>(null);
  const [letra, setLetra] = useState("");
  const [nombreEps, setNombreEps] = useState("");
  const [activo, setActivo] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const queryNorm = useMemo(() => normalizeSearchText(busqueda), [busqueda]);
  const itemsFiltrados = useMemo(
    () => items.filter((l) => matchesLetraSearch(l, queryNorm)),
    [items, queryNorm],
  );

  const totalItems = itemsFiltrados.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / LETRAS_PAGE_SIZE));
  const pageSafe = Math.min(currentPage, totalPages);
  const itemsPaginados = useMemo(
    () =>
      itemsFiltrados.slice(
        (pageSafe - 1) * LETRAS_PAGE_SIZE,
        pageSafe * LETRAS_PAGE_SIZE,
      ),
    [itemsFiltrados, pageSafe],
  );
  const visiblePages = useMemo(
    () => buildVisiblePages(pageSafe, totalPages),
    [pageSafe, totalPages],
  );
  const rangoInicio = totalItems === 0 ? 0 : (pageSafe - 1) * LETRAS_PAGE_SIZE + 1;
  const rangoFin = totalItems === 0 ? 0 : Math.min(pageSafe * LETRAS_PAGE_SIZE, totalItems);

  useEffect(() => {
    setCurrentPage(1);
  }, [queryNorm]);

  useEffect(() => {
    setCurrentPage((p) => Math.min(p, totalPages));
  }, [totalPages]);

  const reload = useCallback(async () => {
    setListLoading(true);
    try {
      const rows = await api.digiturno.listLetras(token);
      setItems(rows);
    } finally {
      setListLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { letra: letra.toUpperCase().slice(0, 10), nombre_eps: nombreEps, activo };
    try {
      if (edit) await api.digiturno.updateLetra(token, edit.id, body);
      else await api.digiturno.createLetra(token, body);
      setOpen(false);
      toast.success("Guardado");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    }
  };

  const openEdit = (l: DigiturnoLetra) => {
    setEdit(l);
    setLetra(l.letra);
    setNombreEps(l.nombre_eps);
    setActivo(l.activo);
    setOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.digiturno.deleteLetra(token, deleteTarget.id);
      toast.success(`Letra ${deleteTarget.letra} eliminada`);
      setDeleteTarget(null);
      await reload();
    } catch (err) {
      const msg =
        err instanceof ApiHttpError
          ? err.message
          : err instanceof Error
            ? err.message
            : "No se pudo eliminar";
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-slate-800">Letras por EPS</h2>
        <p className="mt-1 text-sm text-slate-500">Catálogo global de letras y servicios para todas las sedes.</p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block min-w-0 flex-1 sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <input
            type="text"
            autoComplete="off"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por letra o nombre de EPS..."
            className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-9 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
          />
          {busqueda.length > 0 && (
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
        <button
          type="button"
          onClick={() => {
            setEdit(null);
            setLetra("");
            setNombreEps("");
            setActivo(true);
            setOpen(true);
          }}
          className="shrink-0 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"
        >
          Nueva letra
        </button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-24 px-6 py-3.5 font-semibold">Letra</th>
              <th className="min-w-[12rem] px-6 py-3.5 font-semibold">EPS</th>
              <th className="w-28 px-6 py-3.5 font-semibold">Estado</th>
              <th className="w-28 px-6 py-3.5 text-right font-semibold">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {listLoading ? (
              <tr>
                <td colSpan={4} className="p-0">
                  <AdminLoader
                    variant="compact"
                    mensaje="Cargando catálogo de letras y EPS..."
                    subtitulo=""
                  />
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-6 py-6 text-center text-slate-500">
                  Sin datos
                </td>
              </tr>
            ) : itemsFiltrados.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-6 py-6 text-center text-slate-500">
                  No se encontraron letras o EPS que coincidan con &apos;{busqueda}&apos;.
                </td>
              </tr>
            ) : (
              itemsPaginados.map((l) => (
                <tr key={l.id} className="text-slate-700">
                  <td className="px-6 py-3.5 font-bold text-rose-600">{l.letra}</td>
                  <td className="px-6 py-3.5 text-left">{l.nombre_eps}</td>
                  <td className="px-6 py-3.5">
                    {l.activo ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                        Activo
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                        Inactivo
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-3.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(l)}
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-rose-600"
                        aria-label={`Editar letra ${l.letra}`}
                      >
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(l)}
                        className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Eliminar letra ${l.letra}`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        </div>
        {items.length > 0 && (
          <div className="flex flex-col items-center justify-between gap-3 rounded-b-2xl border-t border-slate-100 bg-white px-6 py-3.5 sm:flex-row">
            <p className="text-xs text-slate-500">
              {totalItems === 0
                ? "0 letras"
                : `Mostrando ${rangoInicio}–${rangoFin} de ${totalItems} letras`}
            </p>
            <nav className="flex flex-wrap items-center justify-end gap-1" aria-label="Paginación letras">
              <button
                type="button"
                aria-label="Página anterior"
                disabled={pageSafe <= 1 || totalItems === 0}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Anterior
              </button>
              {visiblePages.map((p, idx) =>
                p === "ellipsis" ? (
                  <span key={`e-${idx}`} className="px-2 text-slate-400">
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    disabled={totalItems === 0}
                    onClick={() => setCurrentPage(p)}
                    className={`min-w-[2.25rem] rounded-lg px-2 py-1.5 text-sm font-semibold tabular-nums transition-colors ${
                      p === pageSafe
                        ? "bg-rose-600 text-white shadow-sm"
                        : "border border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                    aria-current={p === pageSafe ? "page" : undefined}
                  >
                    {p}
                  </button>
                ),
              )}
              <button
                type="button"
                aria-label="Página siguiente"
                disabled={pageSafe >= totalPages || totalItems === 0}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Siguiente
              </button>
            </nav>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {itemsFiltrados.filter((l) => l.activo).map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => openEdit(l)}
            className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm hover:border-rose-200"
          >
            <span className="font-black text-rose-600">{l.letra}</span> · {l.nombre_eps}
          </button>
        ))}
      </div>
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-slate-900">¿Eliminar la letra {deleteTarget.letra}?</h3>
            <p className="mt-1 text-sm text-slate-600">{deleteTarget.nombre_eps}</p>
            <p className="mt-3 text-sm text-slate-500">
              Esta acción eliminará la letra del catálogo global. Si ya tiene turnos en el historial, el sistema no
              permitirá borrarla; en ese caso desactívala.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-gray-200 px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? "Eliminando…" : "Eliminar"}
              </button>
            </div>
          </div>
        </div>
      )}
      <Modal open={open} title={edit ? "Editar letra" : "Nueva letra"} onClose={() => setOpen(false)} onSubmit={onSubmit}>
        <label className="text-sm text-slate-600">
          Letra
          <input
            className={inputClass()}
            value={letra}
            onChange={(e) => setLetra(e.target.value.toUpperCase())}
            maxLength={10}
            required
          />
        </label>
        <label className="text-sm text-slate-600">
          EPS / Servicio
          <input className={inputClass()} value={nombreEps} onChange={(e) => setNombreEps(e.target.value)} required />
        </label>
        <ToggleSwitch checked={activo} onChange={setActivo} label="Activo" />
      </Modal>
    </div>
  );
}

function VentanillasPanel({
  token,
  sedes,
  salas,
  isAdmin,
}: {
  token: string;
  sedes: Sede[];
  salas: Sala[];
  isAdmin: boolean;
}) {
  const navigate = useNavigate();
  const [sedeId, setSedeId] = useState<number | "">("");
  const [salaId, setSalaId] = useState<number | "">("");
  const [items, setItems] = useState<DigiturnoVentanilla[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<DigiturnoVentanilla | null>(null);
  const [modalSedeId, setModalSedeId] = useState<number | "">("");
  const [modalSalaId, setModalSalaId] = useState<number | "">("");
  const [numero, setNumero] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [activo, setActivo] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<DigiturnoVentanilla | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [expandSalaPulse, setExpandSalaPulse] = useState<{ key: string } | null>(null);
  const [autoModalVentanilla, setAutoModalVentanilla] = useState<DigiturnoVentanilla | null>(null);
  const [savingLlamadoAuto, setSavingLlamadoAuto] = useState(false);
  const [autoResetGlobalActivo, setAutoResetGlobalActivo] = useState(false);

  const salasFiltradas = useMemo(
    () => (sedeId === "" ? salas : salas.filter((s) => s.sede_id === sedeId)),
    [salas, sedeId],
  );

  const modalSalas = useMemo(
    () => (modalSedeId === "" ? [] : salas.filter((s) => s.sede_id === modalSedeId)),
    [salas, modalSedeId],
  );

  const reload = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) setListLoading(true);
    try {
      const rows = await api.digiturno.listVentanillas(token, {
        sedeId: sedeId === "" ? undefined : sedeId,
        salaId: salaId === "" ? undefined : salaId,
      });
      setItems(rows);
    } finally {
      if (!options?.silent) setListLoading(false);
    }
  }, [token, sedeId, salaId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const id = window.setInterval(() => void reload({ silent: true }), 12_000);
    return () => window.clearInterval(id);
  }, [reload]);

  const onGestionarPiso = (nextSedeId: number, nextSalaId: number) => {
    navigate("/admin/digiturno/ventanillas/asignacion", {
      state: { sedeId: nextSedeId, salaId: nextSalaId },
    });
  };

  const openNueva = () => {
    setEdit(null);
    setNumero("");
    setDescripcion("");
    setActivo(true);
    const preSede: number | "" = sedeId !== "" ? sedeId : (sedes[0]?.id ?? "");
    setModalSedeId(preSede);
    const salasDeSede =
      typeof preSede === "number" ? salas.filter((s) => s.sede_id === preSede) : [];
    setModalSalaId(salasDeSede[0]?.id ?? "");
    setOpen(true);
  };

  const openEditar = (v: DigiturnoVentanilla) => {
    setEdit(v);
    setNumero(v.numero);
    setDescripcion(v.descripcion ?? "");
    setActivo(v.activo);
    const sala = salas.find((s) => s.id === v.sala_id);
    const sedeDeSala = sala?.sede_id ?? "";
    setModalSedeId(sedeDeSala);
    setModalSalaId(v.sala_id);
    setOpen(true);
  };

  const onModalSedeChange = (next: number | "") => {
    setModalSedeId(next);
    const first = next === "" ? "" : salas.find((s) => s.sede_id === next)?.id ?? "";
    setModalSalaId(first);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (edit) {
        if (modalSalaId === "") {
          toast.error("Selecciona una sala");
          return;
        }
        const body = {
          sala_id: Number(modalSalaId),
          numero,
          descripcion,
          activo,
        };
        await api.digiturno.updateVentanilla(token, edit.id, body);
      } else {
        if (modalSalaId === "") {
          toast.error("Selecciona una sala");
          return;
        }
        await api.digiturno.createVentanilla(token, {
          sala_id: Number(modalSalaId),
          numero,
          descripcion,
          activo,
        });
        if (modalSedeId !== "") {
          setExpandSalaPulse({
            key: salaKeyFor(Number(modalSedeId), Number(modalSalaId)),
          });
        }
      }
      setOpen(false);
      toast.success("Guardado");
      await reload();
    } catch (err) {
      const msg =
        err instanceof ApiHttpError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Error";
      toast.error(msg);
    }
  };

  const desactivarLlamadoAutomatico = async (v: DigiturnoVentanilla) => {
    try {
      await api.digiturno.patchVentanillaLlamadoAutomatico(token, v.id, {
        llamado_automatico: false,
        tiempo_espera_segundos: v.tiempo_espera_segundos ?? 15,
      });
      toast.success(`Llamado automático desactivado · Ventanilla ${v.numero}`);
      await reload({ silent: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo desactivar");
    }
  };

  const guardarLlamadoAutomatico = async (tiempoEsperaSegundos: number) => {
    if (!autoModalVentanilla) return;
    setSavingLlamadoAuto(true);
    try {
      await api.digiturno.patchVentanillaLlamadoAutomatico(token, autoModalVentanilla.id, {
        llamado_automatico: true,
        tiempo_espera_segundos: tiempoEsperaSegundos,
      });
      toast.success(`Llamado automático activo · Ventanilla ${autoModalVentanilla.numero}`);
      setAutoModalVentanilla(null);
      await reload({ silent: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSavingLlamadoAuto(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.digiturno.deleteVentanilla(token, deleteTarget.id);
      toast.success(`Ventanilla ${deleteTarget.numero} eliminada`);
      setDeleteTarget(null);
      await reload();
    } catch (err) {
      const msg =
        err instanceof ApiHttpError
          ? err.message
          : err instanceof Error
            ? err.message
            : "No se pudo eliminar";
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-slate-800">Ventanillas de facturación</h2>
          <p className="mt-1 text-sm text-slate-500">
            Administra las ventanillas activas por sede y piso.
          </p>
        </div>
        <button
          type="button"
          onClick={openNueva}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#E11D48] px-4 py-2.5 text-sm font-medium text-white hover:bg-rose-700"
        >
          <Plus className="h-4 w-4" aria-hidden />
          Nueva ventanilla
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm text-slate-600">
          Sede
          <CustomSelect
            className="mt-1"
            value={sedeId}
            placeholder="Todas las sedes"
            options={[
              { value: "", label: "Todas las sedes" },
              ...sedes.map((s) => ({ value: s.id, label: s.nombre })),
            ]}
            onChange={(v) => {
              setSedeId(v === "" ? "" : Number(v));
              setSalaId("");
            }}
          />
        </label>
        <label className="text-sm text-slate-600">
          Sala
          <CustomSelect
            className="mt-1"
            value={salaId}
            placeholder="Todas"
            options={[
              { value: "", label: "Todas" },
              ...salasFiltradas.map((s) => ({ value: s.id, label: s.nombre })),
            ]}
            onChange={(v) => setSalaId(v === "" ? "" : Number(v))}
          />
        </label>
      </div>

      {listLoading && items.length === 0 ? (
        <AdminLoader mensaje="Cargando configuración de ventanillas..." />
      ) : (
        <ResumenGestionVentanillas
          token={token}
          canEditAutoReset={isAdmin}
          onAutoResetActivoChange={setAutoResetGlobalActivo}
          sedes={sedes}
          salas={salas}
          ventanillas={items}
          sedeId={sedeId}
          salaId={salaId}
          autoResetGlobalActivo={autoResetGlobalActivo}
          onGestionarPiso={onGestionarPiso}
          onEditVentanilla={openEditar}
          onDeleteVentanilla={setDeleteTarget}
          onActivarLlamadoAutomatico={setAutoModalVentanilla}
          onDesactivarLlamadoAutomatico={(v) => void desactivarLlamadoAutomatico(v)}
          onEditarLlamadoAutomatico={setAutoModalVentanilla}
          onVerTodosLosPisos={() => setSalaId("")}
          expandSalaPulse={expandSalaPulse}
        />
      )}

      <LlamadoAutomaticoVentanillaModal
        open={autoModalVentanilla !== null}
        ventanilla={autoModalVentanilla}
        sedes={sedes}
        salas={salas}
        saving={savingLlamadoAuto}
        onCancel={() => !savingLlamadoAuto && setAutoModalVentanilla(null)}
        onSave={(seg) => void guardarLlamadoAutomatico(seg)}
      />

      <Modal
        open={open}
        title={edit ? "Editar ventanilla" : "Nueva ventanilla"}
        onClose={() => setOpen(false)}
        onSubmit={onSubmit}
      >
        <label className="text-sm text-slate-600">
          Sede
          <CustomSelect
            className="mt-1"
            value={modalSedeId}
            placeholder="Sede…"
            options={sedes.map((s) => ({ value: s.id, label: s.nombre }))}
            onChange={(v) => onModalSedeChange(v === "" ? "" : Number(v))}
          />
        </label>
        <label className="text-sm text-slate-600">
          Sala / Piso
          <CustomSelect
            className="mt-1"
            value={modalSalaId}
            placeholder="Sala / Piso…"
            options={modalSalas.map((s) => ({ value: s.id, label: s.nombre }))}
            onChange={(v) => setModalSalaId(v === "" ? "" : Number(v))}
          />
        </label>
        <label className="text-sm text-slate-600">
          Número
          <input className={inputClass()} value={numero} onChange={(e) => setNumero(e.target.value)} required />
        </label>
        <label className="text-sm text-slate-600">
          Descripción
          <input className={inputClass()} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        </label>
        <ToggleSwitch checked={activo} onChange={setActivo} label="Activo" />
      </Modal>

      <Modal
        open={deleteTarget !== null}
        title="Eliminar ventanilla"
        onClose={() => !deleting && setDeleteTarget(null)}
        onSubmit={(e) => {
          e.preventDefault();
          void confirmDelete();
        }}
        submitLabel="Eliminar"
        saving={deleting}
        savingLabel="Eliminando…"
      >
        <p className="text-sm text-slate-600">
          ¿Eliminar la ventanilla{" "}
          <span className="font-semibold text-slate-800">{deleteTarget?.numero}</span>? Esta acción no
          se puede deshacer si no tiene turnos en el historial.
        </p>
      </Modal>
    </div>
  );
}