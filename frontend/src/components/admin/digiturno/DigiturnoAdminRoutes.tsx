import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Pencil, Plus, Search, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";

import { ApiHttpError } from "../../../lib/api";

import { Modal } from "../Modal";
import { ToggleSwitch } from "../ToggleSwitch";
import { ResumenGestionVentanillas } from "./ResumenGestionVentanillas";
import { VentanillaLetraAsignacionPanel } from "./VentanillaLetraAsignacionPanel";
import { api } from "../../../lib/api";
import { todayIsoBogota } from "../../../lib/dateBogota";
import type {
  DigiturnoEstadisticas,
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

function SimpleTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            {headers.map((h) => (
              <th key={h} className="px-4 py-3 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className="px-4 py-6 text-center text-slate-500">
                Sin datos
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => (
              <tr key={idx} className="text-slate-700">
                {row.map((cell, cidx) => (
                  <td key={cidx} className="px-4 py-3">
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function DigiturnoAdminRoutes({
  token,
  sedes,
  salas,
}: {
  token: string;
  sedes: Sede[];
  salas: Sala[];
}) {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="estadisticas" replace />} />
      <Route path="estadisticas" element={<EstadisticasPanel token={token} sedes={sedes} salas={salas} />} />
      <Route path="prioridades" element={<PrioridadesPanel token={token} />} />
      <Route path="letras" element={<LetrasPanel token={token} />} />
      <Route
        path="ventanillas"
        element={<VentanillasPanel token={token} sedes={sedes} salas={salas} />}
      />
      <Route
        path="ventanillas/asignacion"
        element={<VentanillaLetraAsignacionPanel token={token} sedes={sedes} salas={salas} />}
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
  const [letras, setLetras] = useState<DigiturnoLetra[]>([]);
  const [data, setData] = useState<DigiturnoEstadisticas | null>(null);
  const [loading, setLoading] = useState(false);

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
      });
      setData(res);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al cargar estadísticas");
    } finally {
      setLoading(false);
    }
  }, [token, fechaInicio, fechaFin, sedeId, salaId, letraId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const fmtMin = (v: number | null | undefined) =>
    v == null ? "—" : `${v.toFixed(1)} min`;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-slate-800">Estadísticas y Tiempos</h2>
        <p className="mt-1 text-sm text-slate-500">Seguimiento operativo de Digiturno.</p>
      </div>

      <div className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm md:grid-cols-2 lg:grid-cols-5">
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
          <select className={inputClass()} value={sedeId} onChange={(e) => setSedeId(e.target.value ? Number(e.target.value) : "")}>
            <option value="">Todas</option>
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-slate-600">
          Sala / Piso
          <select className={inputClass()} value={salaId} onChange={(e) => setSalaId(e.target.value ? Number(e.target.value) : "")}>
            <option value="">Todas</option>
            {salasFiltradas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-slate-600">
          EPS / Letra
          <select className={inputClass()} value={letraId} onChange={(e) => setLetraId(e.target.value ? Number(e.target.value) : "")}>
            <option value="">Todas</option>
            {letras.map((l) => (
              <option key={l.id} value={l.id}>
                {l.letra} — {l.nombre_eps}
              </option>
            ))}
          </select>
        </label>
      </div>

      <button
        type="button"
        onClick={() => void cargar()}
        disabled={loading}
        className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60"
      >
        {loading ? "Cargando…" : "Actualizar"}
      </button>

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <KpiCard label="Fichas emitidas" value={data.total_emitidos} />
            <KpiCard label="Facturadas" value={data.total_facturados} />
            <KpiCard label="Atendidas médico" value={data.total_medico} />
            <KpiCard label="No presentados" value={data.total_no_presentado} />
            <KpiCard label="Anulados" value={data.total_anulados} />
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Recepción → llamado fact." value={fmtMin(data.promedio_espera_recepcion_a_llamado_min)} />
            <KpiCard label="Atención ventanilla" value={fmtMin(data.promedio_atencion_facturacion_min)} />
            <KpiCard label="Fin fact. → llamado médico" value={fmtMin(data.promedio_espera_fact_a_medico_min)} />
            <KpiCard label="Ciclo total paciente" value={fmtMin(data.promedio_ciclo_total_min)} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <SimpleTable
              headers={["EPS / Letra", "Servicio", "Total"]}
              rows={data.por_letra.map((r) => [r.etiqueta ?? "", r.detalle ?? "", r.total ?? 0])}
            />
            <SimpleTable
              headers={["Prioridad", "Total"]}
              rows={data.por_prioridad.map((r) => [r.etiqueta ?? "", r.total ?? 0])}
            />
            <SimpleTable
              headers={["Ventanilla", "Total"]}
              rows={data.por_ventanilla.map((r) => [r.etiqueta ?? "", r.total ?? 0])}
            />
            <SimpleTable
              headers={["Hora del día", "Fichas"]}
              rows={data.por_hora.map((r) => [r.etiqueta ?? "", r.total ?? 0])}
            />
          </div>
        </>
      )}
    </div>
  );
}

function PrioridadesPanel({ token }: { token: string }) {
  const [items, setItems] = useState<DigiturnoPrioridad[]>([]);
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DigiturnoPrioridad | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [edit, setEdit] = useState<DigiturnoPrioridad | null>(null);
  const [nombre, setNombre] = useState("");
  const [nivel, setNivel] = useState(99);
  const [activo, setActivo] = useState(true);
  const [busqueda, setBusqueda] = useState("");

  const queryNorm = useMemo(() => normalizeSearchText(busqueda), [busqueda]);
  const itemsFiltrados = useMemo(
    () => items.filter((p) => matchesPrioridadSearch(p, queryNorm)),
    [items, queryNorm],
  );

  const reload = useCallback(async () => {
    const rows = await api.digiturno.listPrioridades(token, false);
    setItems(rows);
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
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar prioridad por nombre..."
            className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-9 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
          />
          {busqueda.length > 0 && (
            <button
              type="button"
              onClick={() => setBusqueda("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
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
      <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">ID</th>
              <th className="px-4 py-3 font-semibold">Nombre</th>
              <th className="px-4 py-3 font-semibold">Nivel</th>
              <th className="px-4 py-3 font-semibold">Estado</th>
              <th className="px-4 py-3 text-right font-semibold">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  Sin datos
                </td>
              </tr>
            ) : itemsFiltrados.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  No se encontraron prioridades que coincidan con &apos;{busqueda}&apos;.
                </td>
              </tr>
            ) : (
              itemsFiltrados.map((p) => (
                <tr key={p.id} className="text-slate-700">
                  <td className="px-4 py-3 tabular-nums">{p.id}</td>
                  <td className="px-4 py-3 font-medium">{p.nombre}</td>
                  <td className="px-4 py-3 tabular-nums">{p.nivel_prioridad}</td>
                  <td className="px-4 py-3">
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
                  <td className="px-4 py-3">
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
      <div className="flex flex-wrap gap-2">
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

function LetrasPanel({ token }: { token: string }) {
  const [items, setItems] = useState<DigiturnoLetra[]>([]);
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DigiturnoLetra | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [edit, setEdit] = useState<DigiturnoLetra | null>(null);
  const [letra, setLetra] = useState("");
  const [nombreEps, setNombreEps] = useState("");
  const [activo, setActivo] = useState(true);
  const [busqueda, setBusqueda] = useState("");

  const queryNorm = useMemo(() => normalizeSearchText(busqueda), [busqueda]);
  const itemsFiltrados = useMemo(
    () => items.filter((l) => matchesLetraSearch(l, queryNorm)),
    [items, queryNorm],
  );

  const reload = useCallback(async () => {
    const rows = await api.digiturno.listLetras(token);
    setItems(rows);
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
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por letra o nombre de EPS..."
            className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-9 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
          />
          {busqueda.length > 0 && (
            <button
              type="button"
              onClick={() => setBusqueda("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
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
      <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">ID</th>
              <th className="px-4 py-3 font-semibold">Letra</th>
              <th className="px-4 py-3 font-semibold">EPS</th>
              <th className="px-4 py-3 font-semibold">Estado</th>
              <th className="px-4 py-3 text-right font-semibold">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  Sin datos
                </td>
              </tr>
            ) : itemsFiltrados.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  No se encontraron letras o EPS que coincidan con &apos;{busqueda}&apos;.
                </td>
              </tr>
            ) : (
              itemsFiltrados.map((l) => (
                <tr key={l.id} className="text-slate-700">
                  <td className="px-4 py-3 tabular-nums">{l.id}</td>
                  <td className="px-4 py-3 font-bold text-rose-600">{l.letra}</td>
                  <td className="px-4 py-3">{l.nombre_eps}</td>
                  <td className="px-4 py-3">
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
                  <td className="px-4 py-3">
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
}: {
  token: string;
  sedes: Sede[];
  salas: Sala[];
}) {
  const [sedeId, setSedeId] = useState<number | "">("");
  const [salaId, setSalaId] = useState<number | "">("");
  const [items, setItems] = useState<DigiturnoVentanilla[]>([]);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<DigiturnoVentanilla | null>(null);
  const [modalSedeId, setModalSedeId] = useState<number | "">("");
  const [modalSalaId, setModalSalaId] = useState<number | "">("");
  const [numero, setNumero] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [activo, setActivo] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<DigiturnoVentanilla | null>(null);
  const [deleting, setDeleting] = useState(false);

  const salasFiltradas = useMemo(
    () => (sedeId === "" ? salas : salas.filter((s) => s.sede_id === sedeId)),
    [salas, sedeId],
  );

  const modalSalas = useMemo(
    () => (modalSedeId === "" ? [] : salas.filter((s) => s.sede_id === modalSedeId)),
    [salas, modalSedeId],
  );

  const reload = useCallback(async () => {
    const rows = await api.digiturno.listVentanillas(token, {
      sedeId: sedeId === "" ? undefined : sedeId,
      salaId: salaId === "" ? undefined : salaId,
    });
    setItems(rows);
  }, [token, sedeId, salaId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const onGestionarPiso = (nextSedeId: number, nextSalaId: number) => {
    setSedeId(nextSedeId);
    setSalaId(nextSalaId);
  };

  const openNueva = () => {
    setEdit(null);
    setNumero("");
    setDescripcion("");
    setActivo(true);
    const preSede = sedeId !== "" ? sedeId : sedes[0]?.id ?? "";
    setModalSedeId(preSede);
    const salasDeSede =
      preSede === "" ? [] : salas.filter((s) => s.sede_id === preSede);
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
          <select
            className={inputClass()}
            value={sedeId}
            onChange={(e) => {
              setSedeId(e.target.value ? Number(e.target.value) : "");
              setSalaId("");
            }}
          >
            <option value="">Todas las sedes</option>
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-slate-600">
          Sala
          <select
            className={inputClass()}
            value={salaId}
            onChange={(e) => setSalaId(e.target.value ? Number(e.target.value) : "")}
          >
            <option value="">Todas</option>
            {salasFiltradas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ResumenGestionVentanillas
        sedes={sedes}
        salas={salas}
        ventanillas={items}
        sedeId={sedeId}
        salaId={salaId}
        onGestionarPiso={onGestionarPiso}
        onEditVentanilla={openEditar}
        onDeleteVentanilla={setDeleteTarget}
        onVerTodosLosPisos={() => setSalaId("")}
      />

      <Modal
        open={open}
        title={edit ? "Editar ventanilla" : "Nueva ventanilla"}
        onClose={() => setOpen(false)}
        onSubmit={onSubmit}
      >
        <label className="text-sm text-slate-600">
          Sede
          <select
            className={inputClass()}
            value={modalSedeId}
            onChange={(e) => onModalSedeChange(e.target.value ? Number(e.target.value) : "")}
            required
          >
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-slate-600">
          Sala / Piso
          <select
            className={inputClass()}
            value={modalSalaId}
            onChange={(e) => setModalSalaId(e.target.value ? Number(e.target.value) : "")}
            required
          >
            {modalSalas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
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