import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, RefreshCw, Search, Settings2 } from "lucide-react";
import toast from "react-hot-toast";

import { AdminLoader } from "../AdminLoader";
import { Modal } from "../Modal";
import { api } from "../../../lib/api";
import type {
  RecepcionSedeCatalogo,
  RecepcionUsuarioAdminRow,
  RecepcionUsuarioConfigEntry,
  RecepcionUsuariosAdminList,
} from "../../../types";
import { buildVisiblePages } from "../../../lib/pagination";
import { RecepcionAdminSubnav } from "./RecepcionAdminSubnav";

const PAGE_SIZE = 10;

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^@/, "");
}

type AccesosDraft = {
  todas_sedes_salas: boolean;
  sedes_permitidas: number[];
  salas_permitidas: number[];
  pedir_cedula: boolean;
};

function configToDraft(config: RecepcionUsuarioConfigEntry): AccesosDraft {
  return {
    todas_sedes_salas: config.todas_sedes_salas,
    sedes_permitidas: [...config.sedes_permitidas],
    salas_permitidas: [...config.salas_permitidas],
    pedir_cedula: config.pedir_cedula,
  };
}

export function RecepcionUsuariosGestionPanel({ token }: { token: string }) {
  const [data, setData] = useState<RecepcionUsuariosAdminList | null>(null);
  const [loading, setLoading] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [savingUser, setSavingUser] = useState<string | null>(null);
  const [modalUser, setModalUser] = useState<RecepcionUsuarioAdminRow | null>(null);
  const [draft, setDraft] = useState<AccesosDraft | null>(null);
  const [catalogo, setCatalogo] = useState<RecepcionSedeCatalogo[]>([]);
  const [page, setPage] = useState(1);
  const listAnchorRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.digiturno.recepcionUsuariosAdminList(token);
      setData(res);
      setCatalogo(res.catalogo_sedes ?? []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar usuarios de recepción");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const usuariosFiltrados = useMemo(() => {
    const rows = data?.usuarios ?? [];
    const q = normalizeSearch(busqueda);
    if (!q) return rows;
    return rows.filter((u) => {
      const user = u.username.toLowerCase();
      const nombre = (u.nombre ?? "").toLowerCase();
      return user.includes(q) || nombre.includes(q);
    });
  }, [data?.usuarios, busqueda]);

  useEffect(() => {
    setPage(1);
  }, [busqueda]);

  const totalFiltrados = usuariosFiltrados.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltrados / PAGE_SIZE));
  const pageSafe = Math.min(Math.max(1, page), totalPages);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const usuariosPaginados = useMemo(() => {
    const start = (pageSafe - 1) * PAGE_SIZE;
    return usuariosFiltrados.slice(start, start + PAGE_SIZE);
  }, [usuariosFiltrados, pageSafe]);

  const rangeStart = totalFiltrados === 0 ? 0 : (pageSafe - 1) * PAGE_SIZE + 1;
  const rangeEnd =
    totalFiltrados === 0 ? 0 : Math.min(pageSafe * PAGE_SIZE, totalFiltrados);

  const goToPage = (next: number) => {
    const clamped = Math.min(Math.max(1, next), totalPages);
    setPage(clamped);
    listAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const persistConfig = async (
    username: string,
    body: RecepcionUsuarioConfigEntry,
    successMsg: string,
  ) => {
    setSavingUser(username);
    try {
      await api.digiturno.saveRecepcionUsuarioConfig(token, username, body);
      toast.success(successMsg);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setSavingUser(null);
    }
  };

  const onTogglePedirCedula = (row: RecepcionUsuarioAdminRow, next: boolean) => {
    void persistConfig(
      row.username,
      { ...row.config, pedir_cedula: next },
      next ? "Pedir cédula: Sí" : "Pedir cédula: No",
    );
  };

  const abrirAccesos = (row: RecepcionUsuarioAdminRow) => {
    setModalUser(row);
    setDraft(configToDraft(row.config));
  };

  const cerrarModal = () => {
    setModalUser(null);
    setDraft(null);
  };

  const toggleSede = (sedeId: number, sede: RecepcionSedeCatalogo, checked: boolean) => {
    if (!draft) return;
    const salaIds = sede.salas.map((s) => s.id);
    if (checked) {
      const sedes = new Set(draft.sedes_permitidas);
      sedes.add(sedeId);
      const salas = new Set(draft.salas_permitidas);
      for (const id of salaIds) salas.add(id);
      setDraft({
        ...draft,
        sedes_permitidas: [...sedes],
        salas_permitidas: [...salas],
      });
    } else {
      setDraft({
        ...draft,
        sedes_permitidas: draft.sedes_permitidas.filter((id) => id !== sedeId),
        salas_permitidas: draft.salas_permitidas.filter((id) => !salaIds.includes(id)),
      });
    }
  };

  const toggleSala = (sedeId: number, salaId: number, checked: boolean) => {
    if (!draft) return;
    let sedes = [...draft.sedes_permitidas];
    let salas = new Set(draft.salas_permitidas);
    if (checked) {
      salas.add(salaId);
      if (!sedes.includes(sedeId)) sedes.push(sedeId);
    } else {
      salas.delete(salaId);
      const sede = catalogo.find((s) => s.id === sedeId);
      const remaining = sede?.salas.some((s) => salas.has(s.id)) ?? false;
      if (!remaining) sedes = sedes.filter((id) => id !== sedeId);
    }
    setDraft({ ...draft, sedes_permitidas: sedes, salas_permitidas: [...salas] });
  };

  const seleccionarTodasSalasSede = (sede: RecepcionSedeCatalogo) => {
    if (!draft) return;
    const sedes = new Set(draft.sedes_permitidas);
    sedes.add(sede.id);
    const salas = new Set(draft.salas_permitidas);
    for (const s of sede.salas) salas.add(s.id);
    setDraft({ ...draft, sedes_permitidas: [...sedes], salas_permitidas: [...salas] });
  };

  const limpiarSalasSede = (sede: RecepcionSedeCatalogo) => {
    if (!draft) return;
    const salaIds = new Set(sede.salas.map((s) => s.id));
    const salas = draft.salas_permitidas.filter((id) => !salaIds.has(id));
    const sedes = draft.sedes_permitidas.filter((id) => id !== sede.id);
    setDraft({ ...draft, sedes_permitidas: sedes, salas_permitidas: salas });
  };

  const guardarAccesos = async () => {
    if (!modalUser || !draft) return;
    if (!draft.todas_sedes_salas) {
      if (draft.sedes_permitidas.length === 0 || draft.salas_permitidas.length === 0) {
        toast.error("Selecciona al menos una sede y un piso/sala.");
        return;
      }
    }
    const body: RecepcionUsuarioConfigEntry = {
      todas_sedes_salas: draft.todas_sedes_salas,
      sedes_permitidas: draft.todas_sedes_salas ? [] : draft.sedes_permitidas,
      salas_permitidas: draft.todas_sedes_salas ? [] : draft.salas_permitidas,
      pedir_cedula: draft.pedir_cedula,
    };
    await persistConfig(modalUser.username, body, "Accesos actualizados");
    cerrarModal();
  };

  const restablecer = async (row: RecepcionUsuarioAdminRow) => {
    setSavingUser(row.username);
    try {
      await api.digiturno.resetRecepcionUsuarioConfig(token, row.username);
      toast.success("Configuración restablecida (todas las sedes · pedir cédula: Sí)");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo restablecer");
    } finally {
      setSavingUser(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="p-6">
        <RecepcionAdminSubnav />
        <AdminLoader mensaje="Cargando usuarios de recepción…" />
      </div>
    );
  }

  return (
    <div className="p-6">
      <RecepcionAdminSubnav />
      <PanelHeader
        title="Gestión de usuarios recepción"
        subtitle="Define sedes, pisos/salas y si el usuario debe pedir cédula al emitir fichas."
      />

      {data && (
        <SummaryBoard
          total={data.total_recepcion}
          pedirCedula={data.total_pedir_cedula}
          personalizado={data.total_restriccion_personalizada}
        />
      )}

      <div ref={listAnchorRef} className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[12rem] flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre o @usuario…"
            className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
          />
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Actualizar
        </button>
      </div>

      {totalFiltrados === 0 ? (
        <p className="mt-8 text-center text-sm text-slate-500">No hay usuarios que coincidan.</p>
      ) : (
        <>
          <ul className="mt-6 space-y-3">
            {usuariosPaginados.map((row) => (
              <li
                key={row.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">
                      {row.nombre?.trim() || row.username}
                    </p>
                    <p className="text-sm text-slate-500">@{row.username}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          row.es_personalizado
                            ? "bg-sky-100 text-sky-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {row.resumen_acceso}
                      </span>
                      {row.sin_accesos_activos ? (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Sin pisos activos
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-600">Pedir cédula</span>
                      <PedirCedulaSwitch
                        checked={row.config.pedir_cedula}
                        disabled={savingUser === row.username}
                        onChange={(v) => onTogglePedirCedula(row, v)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => abrirAccesos(row)}
                      className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <Settings2 className="h-4 w-4" />
                      Configurar accesos
                    </button>
                    {row.es_personalizado ? (
                      <button
                        type="button"
                        disabled={savingUser === row.username}
                        onClick={() => void restablecer(row)}
                        className="text-sm font-medium text-rose-600 hover:underline disabled:opacity-50"
                      >
                        Restablecer
                      </button>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <UsuariosRecepcionPaginationBar
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            totalFiltrados={totalFiltrados}
            pageSafe={pageSafe}
            totalPages={totalPages}
            onPageChange={goToPage}
          />
        </>
      )}

      <Modal
        open={Boolean(modalUser && draft)}
        title={modalUser ? `Accesos · @${modalUser.username}` : "Accesos"}
        onClose={cerrarModal}
        onSubmit={(e) => {
          e.preventDefault();
          void guardarAccesos();
        }}
        size="gestor"
        submitLabel="Guardar accesos"
      >
        {draft && modalUser ? (
          <div className="space-y-5">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
              <input
                type="checkbox"
                className="mt-1 rounded border-gray-300 text-rose-600 focus:ring-rose-500"
                checked={draft.todas_sedes_salas}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    todas_sedes_salas: e.target.checked,
                    sedes_permitidas: e.target.checked ? [] : draft.sedes_permitidas,
                    salas_permitidas: e.target.checked ? [] : draft.salas_permitidas,
                  })
                }
              />
              <span>
                <span className="block text-sm font-semibold text-slate-900">
                  Todas las sedes y todos los pisos/salas
                </span>
                <span className="mt-1 block text-xs text-slate-500">
                  Desactiva para restringir sedes y pisos concretos.
                </span>
              </span>
            </label>

            {!draft.todas_sedes_salas ? (
              <div className="max-h-[min(55vh,28rem)] space-y-4 overflow-y-auto pr-1">
                {catalogo.map((sede) => {
                  const sedeChecked = draft.sedes_permitidas.includes(sede.id);
                  return (
                    <SedeAccesosBlock
                      key={sede.id}
                      sede={sede}
                      sedeChecked={sedeChecked}
                      draft={draft}
                      onToggleSede={(checked) => toggleSede(sede.id, sede, checked)}
                      onToggleSala={(salaId, checked) => toggleSala(sede.id, salaId, checked)}
                      onSelectAll={() => seleccionarTodasSalasSede(sede)}
                      onClear={() => limpiarSalasSede(sede)}
                    />
                  );
                })}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <span className="font-medium">Pedir cédula al emitir ficha</span>
                <PedirCedulaSwitch
                  checked={draft.pedir_cedula}
                  onChange={(v) => setDraft({ ...draft, pedir_cedula: v })}
                />
              </label>
              <button
                type="button"
                onClick={() => void restablecer(modalUser)}
                className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Restablecer por defecto
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function PedirCedulaSwitch({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`inline-flex items-center gap-1.5 ${disabled ? "opacity-60" : ""}`}>
      <span className={`text-xs font-semibold ${!checked ? "text-slate-800" : "text-slate-400"}`}>
        No
      </span>
      <span className="relative inline-flex h-7 w-12 shrink-0">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          aria-label="Pedir cédula"
        />
        <span className="absolute inset-0 rounded-full bg-slate-300 transition peer-checked:bg-emerald-600 peer-disabled:opacity-70" />
        <span className="absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
      </span>
      <span className={`text-xs font-semibold ${checked ? "text-emerald-700" : "text-slate-400"}`}>
        Sí
      </span>
    </label>
  );
}

function PanelHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header>
      <h2 className="text-2xl font-semibold text-slate-800">{title}</h2>
      <p className="mt-1 max-w-3xl text-sm text-slate-500">{subtitle}</p>
    </header>
  );
}

function SummaryBoard({
  total,
  pedirCedula,
  personalizado,
}: {
  total: number;
  pedirCedula: number;
  personalizado: number;
}) {
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Usuarios RECEPCION</p>
        <p className="mt-1 text-2xl font-semibold text-slate-900">{total}</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Piden cédula</p>
        <p className="mt-1 text-2xl font-semibold text-emerald-700">{pedirCedula}</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Acceso personalizado</p>
        <p className="mt-1 text-2xl font-semibold text-sky-700">{personalizado}</p>
      </div>
    </div>
  );
}

function SedeAccesosBlock({
  sede,
  sedeChecked,
  draft,
  onToggleSede,
  onToggleSala,
  onSelectAll,
  onClear,
}: {
  sede: RecepcionSedeCatalogo;
  sedeChecked: boolean;
  draft: AccesosDraft;
  onToggleSede: (checked: boolean) => void;
  onToggleSala: (salaId: number, checked: boolean) => void;
  onSelectAll: () => void;
  onClear: () => void;
}) {
  return (
    <fieldset className="rounded-xl border border-slate-200 p-4">
      <legend className="sr-only">{sede.nombre}</legend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
          <input
            type="checkbox"
            checked={sedeChecked}
            onChange={(e) => onToggleSede(e.target.checked)}
            className="rounded border-gray-300 text-rose-600 focus:ring-rose-500"
          />
          {sede.nombre}
        </label>
        <div className="flex gap-2 text-xs">
          <button type="button" onClick={onSelectAll} className="font-medium text-rose-600 hover:underline">
            Seleccionar todos
          </button>
          <button type="button" onClick={onClear} className="font-medium text-slate-500 hover:underline">
            Limpiar
          </button>
        </div>
      </div>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {sede.salas.map((sala) => (
          <li key={sala.id}>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/50 px-3 py-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={draft.salas_permitidas.includes(sala.id)}
                onChange={(e) => onToggleSala(sala.id, e.target.checked)}
                className="rounded border-gray-300 text-rose-600 focus:ring-rose-500"
              />
              {sala.nombre}
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

function UsuariosRecepcionPaginationBar({
  rangeStart,
  rangeEnd,
  totalFiltrados,
  pageSafe,
  totalPages,
  onPageChange,
}: {
  rangeStart: number;
  rangeEnd: number;
  totalFiltrados: number;
  pageSafe: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  const visiblePages = buildVisiblePages(pageSafe, totalPages);

  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-slate-600">
        Mostrando {rangeStart}–{rangeEnd} de {totalFiltrados} usuarios
      </p>
      <nav
        className="flex flex-wrap items-center gap-2"
        aria-label="Paginación de usuarios recepción"
      >
        <button
          type="button"
          disabled={pageSafe <= 1}
          onClick={() => onPageChange(pageSafe - 1)}
          className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Anterior
        </button>
        {visiblePages.map((item, idx) =>
          item === "ellipsis" ? (
            <span key={`ellipsis-${idx}`} className="px-1 text-slate-400">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => onPageChange(item)}
              className={`min-w-[2rem] rounded-lg border px-2.5 py-1.5 text-sm font-medium tabular-nums transition-colors ${
                item === pageSafe
                  ? "border-rose-400 bg-rose-50 text-rose-700"
                  : "border-gray-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {item}
            </button>
          ),
        )}
        <button
          type="button"
          disabled={pageSafe >= totalPages}
          onClick={() => onPageChange(pageSafe + 1)}
          className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Siguiente
        </button>
      </nav>
    </div>
  );
}