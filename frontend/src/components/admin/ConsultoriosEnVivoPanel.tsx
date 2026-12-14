import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Building2,
  Calendar,
  Layers,
  RefreshCw,
  Search,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import toast from "react-hot-toast";

import { AdminLoader } from "./AdminLoader";
import { CustomSelect } from "../ui/CustomSelect";
import { api } from "../../lib/api";
import type {
  ConsultoriosEnVivoResponse,
  ConsultorioEnVivoRow,
  SalaEnVivoGroup,
} from "../../types";
import { MedicoAgendaHoyAdminModal } from "./MedicoAgendaHoyAdminModal";
import { SectionVisibilitySwitch } from "./SectionVisibilitySwitch";

const POLL_MS = 10_000;

function adminOcupacionWsUrl(token: string) {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const params = new URLSearchParams({ token });
  return `${proto}://${window.location.host}/ws/admin/ocupacion?${params.toString()}`;
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function formatMinutosAtras(minutos: number | null | undefined): string {
  if (minutos == null) return "";
  if (minutos <= 0) return "hace un momento";
  if (minutos === 1) return "hace 1 min";
  return `hace ${minutos} min`;
}

type EstadoFiltro = "todos" | "en_linea" | "libres";

interface ConsultoriosEnVivoPanelProps {
  token: string;
  onTotalesChange?: (medicosConectados: number) => void;
}

export function ConsultoriosEnVivoPanel({ token, onTotalesChange }: ConsultoriosEnVivoPanelProps) {
  const [data, setData] = useState<ConsultoriosEnVivoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [wsLive, setWsLive] = useState(false);
  const [sedeFilter, setSedeFilter] = useState<number | "">("");
  const [estadoFilter, setEstadoFilter] = useState<EstadoFiltro>("todos");
  const [search, setSearch] = useState("");
  const [openSalasEnVivo, setOpenSalasEnVivo] = useState<Record<number, boolean>>({});
  const [agendaTarget, setAgendaTarget] = useState<{
    row: ConsultorioEnVivoRow;
    salaNombre: string;
  } | null>(null);
  const loadRef = useRef<() => Promise<void>>(async () => {});

  const load = useCallback(async () => {
    try {
      const res = await api.admin.getConsultoriosEnVivo(token);
      setData(res);
      onTotalesChange?.(res.totales.medicos_conectados);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al cargar ocupación");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, onTotalesChange]);

  loadRef.current = load;

  useEffect(() => {
    setLoading(true);
    void load();
    const poll = window.setInterval(() => void loadRef.current(), POLL_MS);
    return () => window.clearInterval(poll);
  }, [load]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let disposed = false;
    let reconnectTimer: number | null = null;
    let retryDelay = 1_500;

    const connect = () => {
      if (disposed) return;
      ws = new WebSocket(adminOcupacionWsUrl(token));
      ws.onopen = () => {
        retryDelay = 1_500;
        setWsLive(true);
      };
      ws.onclose = () => {
        setWsLive(false);
        if (disposed) return;
        const delay = retryDelay;
        retryDelay = Math.min(retryDelay * 2, 15_000);
        reconnectTimer = window.setTimeout(connect, delay);
      };
      ws.onerror = () => ws?.close();
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as { type?: string };
          if (msg.type === "CONSULTORIOS_PRESENCIA_ACTUALIZADA") {
            void loadRef.current();
          }
        } catch {
          /* ignore */
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer != null) window.clearTimeout(reconnectTimer);
      if (ws) {
        ws.onopen = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.onmessage = null;
        ws.close();
      }
    };
  }, [token]);

  const onManualRefresh = () => {
    setRefreshing(true);
    void load();
  };

  const sedeOptions = useMemo(() => data?.sedes ?? [], [data]);

  const filteredSedes = useMemo(() => {
    if (!data) return [];
    const q = normalizeSearch(search);
    return data.sedes
      .filter((sede) => sedeFilter === "" || sede.sede_id === sedeFilter)
      .map((sede) => ({
        ...sede,
        salas: sede.salas
          .map((sala) => ({
            ...sala,
            consultorios: sala.consultorios.filter((c) => matchesConsultorio(c, estadoFilter, q)),
          }))
          .filter((sala) => sala.consultorios.length > 0),
      }))
      .filter((sede) => sede.salas.length > 0);
  }, [data, sedeFilter, estadoFilter, search]);

  const totales = data?.totales;

  if (loading && !data) {
    return (
      <AdminLoader
        mensaje="Cargando ocupación en vivo..."
        subtitulo="Consultando consultorios y médicos conectados en tiempo real..."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-slate-800 flex items-center gap-2">
            <Activity className="h-7 w-7 text-emerald-600" aria-hidden />
            Ocupación en vivo
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Médicos conectados por consultorio, sede y piso en tiempo real.
          </p>
        </div>
        <LiveRefreshBar wsLive={wsLive} refreshing={refreshing} onRefresh={onManualRefresh} />
      </div>

      {totales && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Total consultorios"
            value={totales.total_consultorios}
            icon={<Stethoscope className="h-5 w-5 text-slate-500" />}
          />
          <KpiCard
            label="Ocupados (En línea)"
            value={totales.ocupados}
            highlight="emerald"
            icon={<Activity className="h-5 w-5 text-emerald-600" />}
          />
          <KpiCard
            label="Libres (Disponibles)"
            value={totales.libres}
            icon={<Stethoscope className="h-5 w-5 text-slate-400" />}
          />
          <KpiCard
            label="Médicos conectados"
            value={totales.medicos_conectados}
            icon={<Users className="h-5 w-5 text-slate-500" />}
          />
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-gray-100 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:flex-wrap">
        <CustomSelect
          className="w-full lg:max-w-xs"
          aria-label="Filtrar por sede"
          value={sedeFilter}
          placeholder="Todas las sedes"
          options={[
            { value: "", label: "Todas las sedes" },
            ...sedeOptions.map((s) => ({ value: s.sede_id, label: s.sede_nombre })),
          ]}
          onChange={(v) => setSedeFilter(v === "" ? "" : Number(v))}
        />

        <EstadoPills value={estadoFilter} onChange={setEstadoFilter} />

        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            autoComplete="off"
            className="w-full rounded-lg border border-gray-200 py-2 pl-9 pr-9 text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
            placeholder="Médico, usuario o consultorio..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search.length > 0 && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => setSearch("")}
              aria-label="Limpiar búsqueda"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {filteredSedes.length === 0 ? (
        <p className="text-sm text-slate-500">No hay consultorios que coincidan con los filtros.</p>
      ) : (
        <div className="space-y-10">
          {filteredSedes.map((sede) => (
            <section key={sede.sede_id} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
              <h3 className="mb-5 flex items-center gap-2 text-lg font-bold text-slate-800 border-b border-gray-100 pb-3">
                <Building2 className="h-5 w-5 text-rose-600" aria-hidden />
                {sede.sede_nombre}
              </h3>
              <div className="space-y-3">
                {sede.salas.map((sala) => (
                  <SalaEnVivoBlock
                    key={sala.sala_id}
                    sala={sala}
                    open={Boolean(openSalasEnVivo[sala.sala_id])}
                    onToggle={(visible) =>
                      setOpenSalasEnVivo((prev) => ({ ...prev, [sala.sala_id]: visible }))
                    }
                    onVerAgenda={(row) =>
                      setAgendaTarget({ row, salaNombre: sala.sala_nombre })
                    }
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <MedicoAgendaHoyAdminModal
        open={agendaTarget !== null}
        token={token}
        row={agendaTarget?.row ?? null}
        salaNombre={agendaTarget?.salaNombre ?? ""}
        onClose={() => setAgendaTarget(null)}
      />
    </div>
  );
}

function SalaEnVivoBlock({
  sala,
  open,
  onToggle,
  onVerAgenda,
}: {
  sala: SalaEnVivoGroup & { consultorios: ConsultorioEnVivoRow[] };
  open: boolean;
  onToggle: (visible: boolean) => void;
  onVerAgenda: (row: ConsultorioEnVivoRow) => void;
}) {
  const total = sala.consultorios.length;
  const enLinea = sala.consultorios.filter((c) => c.ocupado).length;
  const consultoriosLabel = total === 1 ? "1 consultorio" : `${total} consultorios`;

  return (
    <motion.div layout className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <Layers className="h-4 w-4 shrink-0 text-[#E11D48]" aria-hidden />
          <span className="font-semibold text-slate-800">{sala.sala_nombre}</span>
          {enLinea > 0 && (
            <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
              {enLinea === 1 ? "1 en línea" : `${enLinea} en línea`}
            </span>
          )}
          <span className="inline-flex rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600">
            {consultoriosLabel}
          </span>
        </div>
        <SectionVisibilitySwitch
          id={`sala-en-vivo-${sala.sala_id}`}
          visible={open}
          onChange={onToggle}
        />
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="consultorios"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {sala.consultorios.map((c) => (
                <ConsultorioCard key={c.consultorio_id} row={c} onVerAgenda={onVerAgenda} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function matchesConsultorio(c: ConsultorioEnVivoRow, estado: EstadoFiltro, q: string): boolean {
  if (estado === "en_linea" && !c.ocupado) return false;
  if (estado === "libres" && c.ocupado) return false;
  if (!q) return true;
  const hay = [
    c.numero,
    c.descripcion ?? "",
    c.medico_nombre ?? "",
    c.username ?? "",
  ]
    .map(normalizeSearch)
    .join(" ");
  return hay.includes(q);
}

function KpiCard({
  label,
  value,
  icon,
  highlight,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  highlight?: "emerald";
}) {
  const border =
    highlight === "emerald"
      ? "border-emerald-200 bg-emerald-50/40"
      : "border-gray-100 bg-white";
  const valueClass = highlight === "emerald" ? "text-emerald-700" : "text-slate-800";
  return (
    <div className={`rounded-xl border p-4 shadow-sm ${border}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        {icon}
      </div>
      <p className={`mt-2 text-3xl font-bold tabular-nums ${valueClass}`}>{value}</p>
    </div>
  );
}

function LiveRefreshBar({
  wsLive,
  refreshing,
  onRefresh,
}: {
  wsLive: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
        <span
          className={`h-2 w-2 rounded-full ${wsLive ? "bg-emerald-500 animate-pulse" : "bg-slate-300"}`}
          aria-hidden
        />
        En vivo
      </span>
      <button
        type="button"
        onClick={onRefresh}
        disabled={refreshing}
        className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
      >
        <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
        Actualizar
      </button>
    </div>
  );
}

function EstadoPills({
  value,
  onChange,
}: {
  value: EstadoFiltro;
  onChange: (v: EstadoFiltro) => void;
}) {
  const pills: { id: EstadoFiltro; label: string }[] = [
    { id: "todos", label: "Todos" },
    { id: "en_linea", label: "En línea" },
    { id: "libres", label: "Libres" },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {pills.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onChange(p.id)}
          className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
            value === p.id
              ? "bg-rose-600 text-white"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

function ConsultorioCard({
  row,
  onVerAgenda,
}: {
  row: ConsultorioEnVivoRow;
  onVerAgenda: (row: ConsultorioEnVivoRow) => void;
}) {
  const title = row.descripcion?.trim()
    ? `Consultorio ${row.numero} — ${row.descripcion}`
    : `Consultorio ${row.numero}`;

  if (row.ocupado) {
    return (
      <article className="flex flex-col rounded-xl border border-emerald-200 bg-emerald-50/30 p-4 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold text-slate-800">{title}</p>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
            En línea
          </span>
        </div>
        <p className="mt-3 text-base font-bold text-slate-900">{row.medico_nombre || "Médico"}</p>
        {row.username && <p className="text-sm text-slate-600">@{row.username}</p>}
        {row.connected_at && (
          <p className="mt-2 text-xs text-slate-500">
            Desde {row.connected_at} · {formatMinutosAtras(row.minutos_conectado)}
          </p>
        )}
        <p className="mt-2 text-xs text-slate-600">
          Llamados hoy: <span className="font-semibold">{row.llamados_hoy}</span>
          {row.ultimo_llamado_hora && (
            <span className="text-slate-500"> · Último {row.ultimo_llamado_hora}</span>
          )}
        </p>
        {row.username && (
          <button
            type="button"
            onClick={() => onVerAgenda(row)}
            className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 shadow-sm transition-colors hover:border-emerald-300 hover:bg-emerald-50"
          >
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Ver agenda hoy
          </button>
        )}
      </article>
    );
  }

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-slate-800">{title}</p>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-500">
          Libre
        </span>
      </div>
      <p className="mt-4 text-sm text-slate-500">Sin médico conectado actualmente</p>
    </article>
  );
}