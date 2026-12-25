import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { RefreshCw, Search, X } from "lucide-react";
import toast from "react-hot-toast";

import { api } from "../../../lib/api";
import { formatFechaCorta, getFechaHoyColombia } from "../../../lib/dateBogota";
import { formatDurationMinutesSeconds } from "../../../lib/formatDuration";
import { useDocumentTitle } from "../../../hooks/useDocumentTitle";
import { useMonitoreoWs } from "../../../hooks/useMonitoreoWs";
import { useServerClock } from "../../../hooks/useServerClock";
import type {
  MonitoreoDiaResponse,
  MonitoreoUbicacionLinea,
  MonitoreoUsuarioCard,
  MonitoreoUsuarioDetalleResponse,
} from "../../../types";
import { AdminLoader } from "../AdminLoader";
import { CustomSelect } from "../../ui/CustomSelect";

const labelInput =
  "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100";

const PAGE_SIZE = 10;

type RolF = "todos" | "FACTURACION" | "AUTORIZACIONES";
type EstadoF =
  | "todos"
  | "en_atencion"
  | "cola_sin_llamar"
  | "pausa"
  | "disponible"
  | "desconectado";

const ESTADO_CHIP: Record<
  Exclude<EstadoF, "todos">,
  { label: string; swatch: string; active: string }
> = {
  en_atencion: {
    label: "En atención",
    swatch: "bg-emerald-500",
    active: "bg-emerald-50 border-emerald-300 ring-1 ring-emerald-200",
  },
  cola_sin_llamar: {
    label: "Con cola sin llamar",
    swatch: "bg-red-500",
    active: "bg-red-50 border-red-400 ring-1 ring-red-200",
  },
  pausa: {
    label: "En pausa",
    swatch: "bg-amber-500",
    active: "bg-amber-50 border-amber-300 ring-1 ring-amber-200",
  },
  disponible: {
    label: "Disponibles",
    swatch: "bg-purple-500 border border-purple-600",
    active: "bg-purple-50 border-purple-400 ring-1 ring-purple-200",
  },
  desconectado: {
    label: "Desconectados",
    swatch: "bg-slate-400",
    active: "bg-slate-100 border-slate-300 ring-1 ring-slate-200",
  },
};

function estadoBadgeClass(cod: string) {
  switch (cod) {
    case "en_atencion":
      return "bg-emerald-100 text-emerald-800";
    case "cola_sin_llamar":
      return "bg-red-100 text-red-800";
    case "pausa":
      return "bg-amber-100 text-amber-800";
    case "disponible":
      return "bg-purple-100 text-purple-700";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

function cardClass(cod: string) {
  switch (cod) {
    case "en_atencion":
      return "border-emerald-300 bg-emerald-50/80";
    case "cola_sin_llamar":
      return "border-red-500 bg-red-50/90";
    case "pausa":
      return "border-amber-300 bg-amber-50/80";
    case "disponible":
      return "border-purple-400 bg-purple-50/60";
    default:
      return "border-slate-200 bg-slate-100/60 opacity-75";
  }
}

function cedulaCelda(cedula: string | null | undefined): string {
  return (cedula ?? "").trim();
}

function textoEnColaAhora(
  c: MonitoreoUbicacionLinea & {
    codigo_ficha: string;
    paciente_cedula?: string | null;
    espera_seg: number | null;
  },
): string {
  const ced = cedulaCelda(c.paciente_cedula);
  const partes: string[] = [c.codigo_ficha];
  if (ced) partes.push(ced);
  partes.push(ubicacionTexto(c));
  partes.push(
    `espera ${c.espera_seg != null ? formatDurationMinutesSeconds(c.espera_seg) : "—"}`,
  );
  return partes.join(" · ");
}

function ubicacionTexto(u: {
  ubicacion_linea?: string | null;
  sede_nombre?: string | null;
  piso_sala_nombre?: string | null;
  ventanilla_nombre?: string | null;
}): string {
  if (u.ubicacion_linea) return u.ubicacion_linea;
  const parts = [u.sede_nombre, u.piso_sala_nombre, u.ventanilla_nombre].filter(Boolean);
  return parts.length ? parts.join(" · ") : "—";
}

function PaginacionCompacta({
  page,
  totalPages,
  totalItems,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (p: number) => void;
}) {
  if (totalItems <= PAGE_SIZE) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
      <span>{totalItems} registros</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="rounded-lg border px-2 py-1 disabled:opacity-40 hover:bg-slate-50"
        >
          Anterior
        </button>
        <span>
          Página {page} de {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="rounded-lg border px-2 py-1 disabled:opacity-40 hover:bg-slate-50"
        >
          Siguiente
        </button>
      </div>
    </div>
  );
}

function MonitoreoModalPortal({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

function MonitoreoUsuarioModal({
  token,
  usuarioId,
  onClose,
  serverNow,
  elapsedSeg,
  formatHms,
  fechaLabel,
}: {
  token: string;
  usuarioId: number;
  onClose: () => void;
  serverNow: string | null;
  elapsedSeg: (iso: string | null | undefined) => number;
  formatHms: (s: number) => string;
  fechaLabel: string;
}) {
  const [tab, setTab] = useState<"fichas" | "pausas">("fichas");
  const [pageFichas, setPageFichas] = useState(1);
  const [pagePausas, setPagePausas] = useState(1);
  const [det, setDet] = useState<MonitoreoUsuarioDetalleResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api.digiturno.monitoreoUsuario(token, usuarioId);
      setDet(res);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al cargar detalle");
    } finally {
      setLoading(false);
    }
  }, [token, usuarioId]);

  useEffect(() => {
    setLoading(true);
    setTab("fichas");
    setPageFichas(1);
    setPagePausas(1);
    void load();
  }, [load, usuarioId]);

  const prevServerNow = useRef<string | null>(null);
  useEffect(() => {
    if (!serverNow) return;
    if (prevServerNow.current !== null && prevServerNow.current !== serverNow) {
      void load();
    }
    prevServerNow.current = serverNow;
  }, [serverNow, load]);

  const selectTab = (id: "fichas" | "pausas") => {
    setTab(id);
    if (id === "fichas") setPageFichas(1);
    if (id === "pausas") setPagePausas(1);
  };

  const fichasSorted = useMemo(() => det?.fichas_dia ?? [], [det]);

  const fichasPage = useMemo(() => {
    const total = fichasSorted.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(pageFichas, totalPages);
    const start = (page - 1) * PAGE_SIZE;
    return {
      slice: fichasSorted.slice(start, start + PAGE_SIZE),
      totalPages,
      total,
      page,
    };
  }, [fichasSorted, pageFichas]);

  const timelinePage = useMemo(() => {
    const items = det?.timeline ?? [];
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(pagePausas, totalPages);
    const start = (page - 1) * PAGE_SIZE;
    return { slice: items.slice(start, start + PAGE_SIZE), totalPages, total, page };
  }, [det, pagePausas]);

  const overlay = (
    <div
      className="fixed inset-0 z-[100] m-0 flex items-center justify-center bg-slate-900/50 p-4"
      role="presentation"
      onClick={onClose}
    >
      {loading && !det ? (
        <div onClick={(e) => e.stopPropagation()}>
          <AdminLoader mensaje="Cargando detalle…" />
        </div>
      ) : det ? (
        <div
          className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-xl"
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="shrink-0 border-b px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-slate-900">{det.nombre_completo}</h2>
                <p className="text-sm text-slate-500">
                  @{det.username} · {det.rol} · {fechaLabel}
                </p>
                <p className="text-sm font-medium text-slate-800 mt-1">
                  {det.ubicacion_actual ||
                    (det.ubicaciones_dia[0] &&
                    typeof det.ubicaciones_dia[0] === "object" &&
                    det.ubicaciones_dia[0] !== null
                      ? ubicacionTexto(det.ubicaciones_dia[0] as MonitoreoUbicacionLinea)
                      : "—")}
                </p>
                {det.cambio_ubicacion && det.ubicacion_recorrido && (
                  <p className="text-xs text-amber-800 mt-0.5">
                    Cambió de ubicación: {det.ubicacion_recorrido}
                  </p>
                )}
                <p className="text-sm mt-1 inline-flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${estadoBadgeClass(det.estado_codigo)}`}
                  >
                    {det.estado}
                  </span>
                  {det.estado_codigo !== "desconectado" && det.estado_desde && (
                    <span className="font-mono text-slate-600 tabular-nums">
                      {formatHms(elapsedSeg(det.estado_desde))}
                    </span>
                  )}
                </p>
              </div>
              <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 border-b bg-slate-50/80 px-4 py-2 text-xs">
            {(
              [
                ["fichas_llamadas", "Fichas llamadas"],
                ["finalizadas", "Finalizadas"],
                ["no_asistio", "No asistió"],
                ["en_cola_ahora", "En cola ahora"],
              ] as const
            ).map(([k, label]) => (
              <span key={k} className="rounded-lg border bg-white px-2 py-1">
                {label}: <strong>{det.kpis[k] ?? "—"}</strong>
              </span>
            ))}
            {det.kpis.promedio_atencion_seg != null && (
              <span className="rounded-lg border bg-white px-2 py-1">
                Prom. atención:{" "}
                <strong>
                  {formatDurationMinutesSeconds(Number(det.kpis.promedio_atencion_seg))}
                </strong>
              </span>
            )}
          </div>
          <div
            className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-0 border-b border-slate-200 px-4 pt-1 sm:gap-x-2"
            role="tablist"
          >
            {(
              [
                ["fichas", `Fichas del día (${det.fichas_dia.length})`],
                ["pausas", "Pausas y desconexiones"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => selectTab(id)}
                className={`relative whitespace-nowrap px-3 py-2 text-sm transition-colors ${
                  tab === id
                    ? "font-medium text-rose-700 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-rose-600"
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 text-sm">
            {tab === "fichas" && (
              <>
                {det.ficha_actual && (
                  <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                    Ficha actual: <strong>{det.ficha_actual.codigo_ficha}</strong> (
                    {det.ficha_actual.estado})
                    {det.ficha_actual.ubicacion_linea && (
                      <span className="block text-xs text-slate-600 mt-1">
                        {det.ficha_actual.ubicacion_linea}
                      </span>
                    )}
                  </div>
                )}
                {det.cola_actual.length > 0 && (
                  <div className="mb-4">
                    <h3 className="font-medium mb-2">En cola ahora</h3>
                    <ul className="space-y-1 text-xs">
                      {det.cola_actual.map((c) => (
                        <li key={c.codigo_ficha}>{textoEnColaAhora(c)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50">
                      <tr>
                        {[
                          "Ficha",
                          "Cédula",
                          "Ubicación",
                          "Estado",
                          "Emisión",
                          "Llamado",
                          "Inicio",
                          "Fin",
                        ].map((h) => (
                          <th
                            key={h}
                            className={`text-left p-2 ${h === "Ficha" || h === "Cédula" ? "whitespace-nowrap" : ""}`}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {fichasPage.slice.map((f) => (
                        <tr
                          key={f.turno_id}
                          className={`border-t ${f.es_actual ? "bg-emerald-50/60" : ""}`}
                        >
                          <td className="p-2 whitespace-nowrap font-medium">{f.codigo_ficha}</td>
                          <td className="p-2 whitespace-nowrap font-mono text-slate-700">
                            {cedulaCelda(f.paciente_cedula)}
                          </td>
                          <td className="p-2 min-w-[140px]">{ubicacionTexto(f)}</td>
                          <td className="p-2">{f.estado}</td>
                          <td className="p-2 whitespace-nowrap">
                            {f.fecha_recepcion?.slice(11, 19) ?? "—"}
                          </td>
                          <td className="p-2 whitespace-nowrap">
                            {f.fecha_llamado?.slice(11, 19) ?? "—"}
                          </td>
                          <td className="p-2 whitespace-nowrap">
                            {f.fecha_inicio_atencion?.slice(11, 19) ?? "—"}
                          </td>
                          <td className="p-2 whitespace-nowrap">
                            {f.fecha_fin_atencion?.slice(11, 19) ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginacionCompacta
                  page={fichasPage.page}
                  totalPages={fichasPage.totalPages}
                  totalItems={fichasPage.total}
                  onPageChange={setPageFichas}
                />
              </>
            )}
            {tab === "pausas" && (
              <>
                {!det.pausas_historicas_disponibles && (
                  <p className="text-amber-800 bg-amber-50 rounded-lg p-2 mb-3 text-xs">
                    Sin historial de pausas registrado para esta fecha.
                  </p>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50">
                      <tr>
                        {["Hora", "Evento", "Ubicación", "Detalle"].map((h) => (
                          <th key={h} className="text-left p-2">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {timelinePage.slice.map((t, i) => (
                        <tr key={`${t.instante}-${i}`} className="border-t">
                          <td className="p-2 whitespace-nowrap text-slate-500">
                            {String(t.instante).slice(11, 19)}
                          </td>
                          <td className="p-2 font-medium">{t.titulo}</td>
                          <td className="p-2 min-w-[120px]">{ubicacionTexto(t)}</td>
                          <td className="p-2 text-slate-600">{t.detalle ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginacionCompacta
                  page={timelinePage.page}
                  totalPages={timelinePage.totalPages}
                  totalItems={timelinePage.total}
                  onPageChange={setPagePausas}
                />
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );

  return <MonitoreoModalPortal>{overlay}</MonitoreoModalPortal>;
}

function MonitoreoCard({
  u,
  elapsedSeg,
  formatHms,
  onClick,
}: {
  u: MonitoreoUsuarioCard;
  elapsedSeg: (iso: string | null | undefined) => number;
  formatHms: (s: number) => string;
  onClick: () => void;
}) {
  const timer =
    u.estado_desde && u.estado_codigo !== "desconectado"
      ? formatHms(elapsedSeg(u.estado_desde))
      : null;
  const descStatic =
    u.estado_codigo === "desconectado" && u.ultima_conexion
      ? `Desc. ${String(u.ultima_conexion).slice(11, 16)}`
      : null;
  const estadoTextClass =
    u.estado_codigo === "disponible"
      ? "text-purple-700"
      : u.estado_codigo === "cola_sin_llamar"
        ? "text-red-700"
        : "text-slate-800";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border p-3 text-left shadow-sm transition hover:shadow-md ${cardClass(u.estado_codigo)}`}
    >
      <div className="flex justify-between gap-2">
        <span
          className="font-semibold text-slate-900 line-clamp-2 leading-tight"
          title={u.nombre_completo}
        >
          {u.username}
        </span>
        <span className="text-[10px] uppercase text-slate-500 shrink-0">{u.rol_corto}</span>
      </div>
      <p
        className="text-[11px] text-slate-600 mt-1 line-clamp-2 leading-snug"
        title={u.ventanilla_resumen ?? undefined}
      >
        {u.ventanilla_resumen ?? "—"}
      </p>
      <p className={`text-xs font-medium mt-2 ${estadoTextClass}`}>{u.estado}</p>
      {u.ficha_actual && <p className="text-xs">{u.ficha_actual}</p>}
      {u.pausa_motivo && <p className="text-xs text-amber-800">{u.pausa_motivo}</p>}
      <p className="text-xs mt-1">
        <strong>{u.fichas_en_cola}</strong> en cola
      </p>
      {timer && <p className="font-mono text-sm mt-1 tabular-nums">{timer}</p>}
      {descStatic && (
        <p className="text-[11px] text-slate-500 mt-1 tabular-nums">{descStatic}</p>
      )}
      <p className="text-[10px] text-slate-500 mt-2">
        Atend. {u.finalizadas_dia} · NP {u.no_asistio_dia}
      </p>
    </button>
  );
}

export function MonitoreoView({ token }: { token: string }) {
  useDocumentTitle("Monitoreo · Digiturno");
  const hoy = getFechaHoyColombia();
  const fechaLabel = `Hoy · ${formatFechaCorta(hoy)}`;
  const [rol, setRol] = useState<RolF>("todos");
  const [sedeId, setSedeId] = useState<number | "">("");
  const [estado, setEstado] = useState<EstadoF>("todos");
  const [search, setSearch] = useState("");
  const [soloConectados, setSoloConectados] = useState(false);
  const [data, setData] = useState<MonitoreoDiaResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalUser, setModalUser] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    try {
      const res = await api.digiturno.monitoreoDia(token);
      setData(res);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al cargar monitoreo");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    setLoading(true);
    void cargar();
  }, [cargar]);

  const wsStatus = useMonitoreoWs(token, true, cargar);
  const { elapsedSeg, formatHms } = useServerClock(data?.server_now ?? null);

  const sedeOptions = useMemo(
    () => [
      { value: "", label: "Todas las sedes" },
      ...(data?.sedes_disponibles ?? []).map((s) => ({
        value: s.sede_id,
        label: s.sede_nombre,
      })),
    ],
    [data],
  );

  const filtrados = useMemo(() => {
    if (!data) return [];
    let list = data.usuarios;
    if (rol !== "todos") list = list.filter((u) => u.rol.toUpperCase() === rol);
    if (estado !== "todos") list = list.filter((u) => u.estado_codigo === estado);
    if (soloConectados) list = list.filter((u) => u.estado_codigo !== "desconectado");
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (u) =>
          u.username.toLowerCase().includes(q) ||
          u.nombre_completo.toLowerCase().includes(q) ||
          (u.ventanilla_nombre ?? "").toLowerCase().includes(q) ||
          (u.sede_nombre ?? "").toLowerCase().includes(q) ||
          (u.ventanilla_resumen ?? "").toLowerCase().includes(q),
      );
    }
    if (sedeId !== "") {
      const nom = data.sedes_disponibles.find((s) => s.sede_id === sedeId)?.sede_nombre;
      if (nom) list = list.filter((u) => u.sede_nombre === nom);
    }
    return list;
  }, [data, rol, estado, search, soloConectados, sedeId]);

  const statusLabel = wsStatus === "live" ? "En vivo" : "Reconectando...";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold text-slate-900">Monitoreo</h1>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
            wsStatus === "live"
              ? "bg-emerald-100 text-emerald-800"
              : "bg-amber-100 text-amber-800"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              wsStatus === "live" ? "bg-emerald-500" : "bg-amber-500"
            }`}
          />
          {statusLabel}
        </span>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700">
          {fechaLabel}
        </span>
      </div>

      <div className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-sm">
            Sede
            <CustomSelect
              className="mt-1 min-w-[160px]"
              value={sedeId}
              onChange={(v) => setSedeId(v === "" ? "" : Number(v))}
              options={sedeOptions}
            />
          </label>
          <label className="text-sm">
            Rol
            <CustomSelect
              className="mt-1 min-w-[140px]"
              value={rol}
              onChange={(v) => setRol(v as RolF)}
              options={[
                { value: "todos", label: "Todos" },
                { value: "FACTURACION", label: "Facturación" },
                { value: "AUTORIZACIONES", label: "Autorizaciones" },
              ]}
            />
          </label>
          <label className="text-sm">
            Estado
            <CustomSelect
              className="mt-1 min-w-[160px]"
              value={estado}
              onChange={(v) => setEstado(v as EstadoF)}
              options={[
                { value: "todos", label: "Todos" },
                { value: "en_atencion", label: "En atención" },
                { value: "cola_sin_llamar", label: "Con cola sin llamar" },
                { value: "pausa", label: "En pausa" },
                { value: "disponible", label: "Disponible sin cola" },
                { value: "desconectado", label: "Desconectado" },
              ]}
            />
          </label>
          <label className="text-sm flex-1 min-w-[200px]">
            Buscar
            <div className="relative mt-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className={labelInput + " pl-9"}
                placeholder="Buscar usuario, nombre o ventanilla..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </label>
          <label className="flex items-center gap-2 text-sm pb-2">
            <input
              type="checkbox"
              checked={soloConectados}
              onChange={(e) => setSoloConectados(e.target.checked)}
            />
            Solo conectados
          </label>
          <button
            type="button"
            onClick={() => void cargar()}
            className="rounded-xl bg-rose-600 text-white px-4 py-2 text-sm flex items-center gap-2"
          >
            <RefreshCw className="h-4 w-4" /> Actualizar
          </button>
        </div>
        {data && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(Object.keys(ESTADO_CHIP) as Array<keyof typeof ESTADO_CHIP>).map((k) => {
              const cfg = ESTADO_CHIP[k];
              const active = estado === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setEstado(estado === k ? "todos" : k)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 transition ${
                    active ? cfg.active : "bg-white border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`w-3 h-3 shrink-0 rounded-[3px] ${cfg.swatch}`}
                    aria-hidden
                  />
                  {cfg.label} ({data.resumen_estados[k]})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {loading && !data && <AdminLoader mensaje="Cargando monitoreo…" />}
      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {filtrados.map((u) => (
            <MonitoreoCard
              key={`${u.usuario_id}-${u.estado_codigo}-${u.estado_desde ?? ""}`}
              u={u}
              elapsedSeg={elapsedSeg}
              formatHms={formatHms}
              onClick={() => setModalUser(u.usuario_id)}
            />
          ))}
        </div>
      )}

      {modalUser != null && (
        <MonitoreoUsuarioModal
          token={token}
          usuarioId={modalUser}
          onClose={() => setModalUser(null)}
          serverNow={data?.server_now ?? null}
          elapsedSeg={elapsedSeg}
          formatHms={formatHms}
          fechaLabel={fechaLabel}
        />
      )}
    </div>
  );
}