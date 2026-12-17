import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Expand, Film, RotateCcw, Search } from "lucide-react";
import toast from "react-hot-toast";

import { api } from "../../lib/api";
import { formatDigiturnoDateTimeSecondsBogota } from "../../lib/dateBogota";
import { extractYoutubeVideoId } from "../../lib/youtube";
import { usePantallaVideoAdminWs } from "../../hooks/usePantallaVideoAdminWs";
import type {
  PantallaVideoAdminState,
  PantallaVideoConfig,
  PantallaVideoScreenRow,
} from "../../types";
import { PantallaInstitutionalPlayer } from "../pantalla/PantallaInstitutionalPlayer";
import { createPortal } from "react-dom";

import { CustomSelect, type SelectOption } from "../ui/CustomSelect";
import { ProduccionTablaPaginationBar } from "./digiturno/ProduccionTablaPaginationBar";
import { AdminLoader } from "./AdminLoader";

const PAGE_SIZE = 6;

const EMPTY_CONFIG: PantallaVideoConfig = {
  tipo: "default",
  url: "",
  youtube_id: "",
  nombre_archivo: "",
  actualizado_en: "",
};

const EMPTY_STATE: PantallaVideoAdminState = {
  default_video: {
    ...EMPTY_CONFIG,
    updated_at: "",
    updated_by: "",
  },
  pantallas: [],
  resumen: {
    total_pantallas: 0,
    en_linea: 0,
    con_video_personalizado: 0,
    usando_global: 0,
  },
};

function formatTs(iso: string | null | undefined): string {
  if (!iso?.trim()) return "—";
  try {
    return formatDigiturnoDateTimeSecondsBogota(iso);
  } catch {
    return iso;
  }
}

function modoLabel(modo: string | null | undefined): string | null {
  if (!modo) return null;
  if (modo === "LLAMADOR") return "Llamador";
  if (modo === "DIGITURNO") return "Digiturno";
  if (modo === "AMBOS") return "Ambos";
  return modo;
}

function previewConfig(
  active: PantallaVideoConfig,
  pendingYoutubeId: string | null,
): PantallaVideoConfig {
  if (pendingYoutubeId) {
    return {
      tipo: "youtube",
      url: "",
      youtube_id: pendingYoutubeId,
      nombre_archivo: "",
      actualizado_en: "preview",
    };
  }
  return active;
}

function configFromDefault(state: PantallaVideoAdminState): PantallaVideoConfig {
  const d = state.default_video;
  return {
    tipo: d.tipo,
    url: d.url,
    youtube_id: d.youtube_id,
    nombre_archivo: d.nombre_archivo,
    actualizado_en: d.actualizado_en || d.updated_at,
  };
}

type ConnFilter = "todas" | "en_linea" | "desconectadas";
type VideoFilter = "todas" | "personalizado" | "heredado";

const CONN_FILTER_OPTIONS: SelectOption[] = [
  { value: "todas", label: "Todas" },
  { value: "en_linea", label: "En línea" },
  { value: "desconectadas", label: "Desconectadas" },
];

const VIDEO_FILTER_OPTIONS: SelectOption[] = [
  { value: "todas", label: "Todas" },
  { value: "personalizado", label: "Personalizado" },
  { value: "heredado", label: "Heredado" },
];

function youtubeDraftFromRow(row: PantallaVideoScreenRow): string {
  if (
    row.es_personalizado &&
    row.video_efectivo.tipo === "youtube" &&
    row.video_efectivo.youtube_id
  ) {
    return `https://www.youtube.com/watch?v=${row.video_efectivo.youtube_id}`;
  }
  return "";
}

function Kpi({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="text-lg font-bold text-slate-900">{value}</p>
    </div>
  );
}

function ScreenCard({
  row,
  token,
  url,
  onUrlChange,
  onUpdated,
}: {
  row: PantallaVideoScreenRow;
  token: string;
  url: string;
  onUrlChange: (value: string) => void;
  onUpdated: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [expand, setExpand] = useState(false);

  const pendingId = useMemo(() => extractYoutubeVideoId(url), [url]);
  const invalid = url.trim().length > 0 && !pendingId;
  const display = previewConfig(row.video_efectivo, pendingId);

  const publish = async () => {
    if (!pendingId) {
      toast.error("Enlace de YouTube no válido.");
      return;
    }
    setSaving(true);
    try {
      await api.admin.putPantallaVideoScreen(token, row.usuario_id, { url: url.trim() });
      toast.success(`Publicado en @${row.username}`);
      onUpdated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo publicar");
    } finally {
      setSaving(false);
    }
  };

  const useGlobal = async () => {
    setSaving(true);
    try {
      await api.admin.clearPantallaVideoScreen(token, row.usuario_id);
      onUrlChange("");
      toast.success(`@${row.username} usa el video global`);
      onUpdated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo restaurar");
    } finally {
      setSaving(false);
    }
  };

  const copyLink = async () => {
    const id = row.video_efectivo.youtube_id;
    if (!id) {
      toast.error("No hay enlace YouTube activo.");
      return;
    }
    const link = `https://www.youtube.com/watch?v=${id}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Enlace copiado");
    } catch {
      toast.error(link);
    }
  };

  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900">@{row.username}</span>
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
            {row.rol}
          </span>
          <span
            className={`inline-flex items-center gap-1 text-xs font-medium ${
              row.en_linea ? "text-emerald-700" : "text-slate-400"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${row.en_linea ? "bg-emerald-500" : "bg-slate-300"}`}
            />
            {row.en_linea ? "En línea" : "Desconectada"}
          </span>
          <span
            className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              row.es_personalizado
                ? "bg-rose-100 text-rose-800"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {row.es_personalizado ? "Personalizado" : "Heredado (Global / Por defecto)"}
          </span>
        </div>
        {row.en_linea ? (
          <div className="flex flex-wrap gap-1.5 text-[10px] text-slate-500">
            {row.sede_nombre ? (
              <span className="rounded bg-slate-50 px-1.5 py-0.5">{row.sede_nombre}</span>
            ) : null}
            {row.sala_nombre ? (
              <span className="rounded bg-slate-50 px-1.5 py-0.5">{row.sala_nombre}</span>
            ) : null}
            {modoLabel(row.modo_pantalla) ? (
              <span className="rounded bg-slate-50 px-1.5 py-0.5">
                {modoLabel(row.modo_pantalla)}
              </span>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-black">
        <PreviewFrame config={display} />
        <button
          type="button"
          onClick={() => setExpand(true)}
          className="absolute right-2 top-2 rounded-lg bg-black/55 px-2 py-1 text-[10px] font-medium text-white backdrop-blur hover:bg-black/70"
        >
          <span className="inline-flex items-center gap-1">
            <Expand className="h-3 w-3" />
            Ampliar
          </span>
        </button>
      </div>

      <div className="space-y-2">
        <input
          type="url"
          value={url}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="Enlace de YouTube para esta pantalla"
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
        />
        {invalid ? (
          <p className="text-[10px] text-red-600">El enlace no es un video válido de YouTube.</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={saving || !pendingId}
            onClick={() => void publish()}
            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            Publicar en esta pantalla
          </button>
          {row.es_personalizado ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void useGlobal()}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-rose-300 hover:text-rose-700 disabled:opacity-50"
            >
              Usar global
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void copyLink()}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
          >
            Copiar enlace
          </button>
        </div>
        <p className="text-[10px] text-slate-500">
          Última actualización (Colombia): {formatTs(row.updated_at)}
        </p>
      </div>

      {expand
        ? createPortal(
            <div
              className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4"
              role="dialog"
              onClick={() => setExpand(false)}
            >
              <div
                className="w-full max-w-5xl rounded-2xl bg-black p-2 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <p className="mb-2 px-2 text-sm font-medium text-white">@{row.username}</p>
                <PreviewFrame config={row.video_efectivo} />
              </div>
            </div>,
            document.body,
          )
        : null}
    </article>
  );
}

function PreviewFrame({ config }: { config: PantallaVideoConfig }) {
  return (
    <div className="aspect-video w-full">
      <PantallaInstitutionalPlayer config={config} showLogo fillParent />
    </div>
  );
}

export function PantallaVideoAdminPanel({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<PantallaVideoAdminState>(EMPTY_STATE);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [search, setSearch] = useState("");
  const [connFilter, setConnFilter] = useState<ConnFilter>("todas");
  const [videoFilter, setVideoFilter] = useState<VideoFilter>("todas");
  const [currentPage, setCurrentPage] = useState(1);
  const [urlDrafts, setUrlDrafts] = useState<Record<number, string>>({});
  const screensSectionRef = useRef<HTMLElement>(null);

  const activeGlobal = useMemo(() => configFromDefault(state), [state]);

  const reload = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.admin.getPantallaVideoAdmin(token);
      setState(data);
      const g = configFromDefault(data);
      setYoutubeUrl(
        g.tipo === "youtube" && g.youtube_id
          ? `https://www.youtube.com/watch?v=${g.youtube_id}`
          : "",
      );
    } catch (e) {
      if (!silent) {
        toast.error(e instanceof Error ? e.message : "No se pudo cargar la configuración");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  usePantallaVideoAdminWs(
    token,
    (snap) => {
      setState(snap);
      const g = configFromDefault(snap);
      setYoutubeUrl((prev) =>
        g.tipo === "youtube" && g.youtube_id
          ? `https://www.youtube.com/watch?v=${g.youtube_id}`
          : prev,
      );
    },
    () => void reload(true),
  );

  const pendingYoutubeId = useMemo(() => extractYoutubeVideoId(youtubeUrl), [youtubeUrl]);
  const youtubeInvalid = youtubeUrl.trim().length > 0 && !pendingYoutubeId;
  const displayGlobal = previewConfig(activeGlobal, pendingYoutubeId);

  const filteredScreens = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.pantallas.filter((row) => {
      if (connFilter === "en_linea" && !row.en_linea) return false;
      if (connFilter === "desconectadas" && row.en_linea) return false;
      if (videoFilter === "personalizado" && !row.es_personalizado) return false;
      if (videoFilter === "heredado" && row.es_personalizado) return false;
      if (!q) return true;
      const hay = `${row.username} ${row.sede_nombre ?? ""} ${row.sala_nombre ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [state.pantallas, search, connFilter, videoFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, connFilter, videoFilter]);

  useEffect(() => {
    const totalPages = Math.max(1, Math.ceil(filteredScreens.length / PAGE_SIZE));
    setCurrentPage((p) => Math.min(p, totalPages));
  }, [filteredScreens.length]);

  const totalPantallas = filteredScreens.length;
  const totalPaginas = Math.max(1, Math.ceil(totalPantallas / PAGE_SIZE));
  const paginaSegura = Math.min(currentPage, totalPaginas);
  const inicioIndice = (paginaSegura - 1) * PAGE_SIZE;
  const pantallasPaginadas = filteredScreens.slice(inicioIndice, inicioIndice + PAGE_SIZE);

  const resolveScreenUrl = useCallback(
    (row: PantallaVideoScreenRow) => {
      if (Object.prototype.hasOwnProperty.call(urlDrafts, row.usuario_id)) {
        return urlDrafts[row.usuario_id];
      }
      return youtubeDraftFromRow(row);
    },
    [urlDrafts],
  );

  const setScreenUrlDraft = useCallback((usuarioId: number, value: string) => {
    setUrlDrafts((prev) => ({ ...prev, [usuarioId]: value }));
  }, []);

  const handleScreensPageChange = useCallback((page: number) => {
    setCurrentPage(page);
    screensSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const saveGlobal = async () => {
    if (!pendingYoutubeId) {
      toast.error("Pega un enlace de YouTube válido.");
      return;
    }
    setSavingGlobal(true);
    try {
      await api.admin.putPantallaVideoGlobal(token, { url: youtubeUrl.trim() });
      toast.success("Video global publicado.");
      await reload(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setSavingGlobal(false);
    }
  };

  const applyToAll = async () => {
    if (
      !window.confirm(
        "¿Aplicar el video global a todas las pantallas? Se eliminarán los videos personalizados.",
      )
    ) {
      return;
    }
    setSavingGlobal(true);
    try {
      if (pendingYoutubeId) {
        await api.admin.putPantallaVideoGlobal(token, {
          url: youtubeUrl.trim(),
          limpiar_personalizados: true,
        });
      } else {
        await api.admin.putPantallaVideoGlobal(token, {
          use_default: true,
          limpiar_personalizados: true,
        });
      }
      toast.success("Video aplicado a todas las pantallas.");
      await reload(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo aplicar");
    } finally {
      setSavingGlobal(false);
    }
  };

  const restoreDefault = async () => {
    setRestoring(true);
    try {
      await api.admin.putPantallaVideoGlobal(token, { use_default: true });
      setYoutubeUrl("");
      toast.success("Video por defecto restaurado como global.");
      await reload(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo restaurar");
    } finally {
      setRestoring(false);
    }
  };

  if (loading) {
    return <AdminLoader mensaje="Cargando video de pantalla…" />;
  }

  const { resumen } = state;

  return (
    <div className="mx-auto max-w-7xl space-y-8 pb-10">
      <header className="space-y-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">Video de Pantalla</h1>
          <p className="text-sm text-slate-600">
            Asigna un video por cada cuenta PANTALLA o usa el global. Los previews se actualizan en
            vivo por WebSocket (silenciados).
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Kpi label="Total pantallas" value={resumen.total_pantallas} />
          <Kpi label="En línea ahora" value={resumen.en_linea} />
          <Kpi label="Con video personalizado" value={resumen.con_video_personalizado} />
          <Kpi label="Usando global / defecto" value={resumen.usando_global} />
        </div>
      </header>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-800">Video global / por defecto</h2>
        <p className="text-xs text-slate-500">
          Activo:{" "}
          <span className="font-medium text-slate-700">
            {activeGlobal.tipo === "default"
              ? "MP4 institucional (bundle local)"
              : `YouTube (${activeGlobal.youtube_id})`}
          </span>
          {state.default_video.updated_at ? (
            <> · {formatTs(state.default_video.updated_at)}</>
          ) : null}
        </p>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Enlace de YouTube</span>
          <input
            type="url"
            value={youtubeUrl}
            onChange={(e) => setYoutubeUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
          />
        </label>
        {youtubeInvalid ? (
          <p className="text-xs text-red-600">El enlace no parece un video válido de YouTube.</p>
        ) : pendingYoutubeId ? (
          <p className="text-xs text-emerald-700">ID detectado: {pendingYoutubeId}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={savingGlobal || !pendingYoutubeId}
            onClick={() => void saveGlobal()}
            className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {savingGlobal ? "Guardando…" : "Guardar y publicar global"}
          </button>
          <button
            type="button"
            disabled={savingGlobal}
            onClick={() => void applyToAll()}
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
          >
            Aplicar a todas las pantallas
          </button>
          <button
            type="button"
            disabled={restoring}
            onClick={() => void restoreDefault()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:border-rose-300 hover:text-rose-700 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            Restaurar video por defecto
          </button>
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-black">
          <PantallaInstitutionalPlayer config={displayGlobal} showLogo />
        </div>
        <p className="flex items-start gap-2 text-xs text-slate-500">
          <Film className="mt-0.5 h-4 w-4 shrink-0" />
          La configuración se guarda en el servidor (archivo JSON local, sin Oracle). Las pantallas
          sin override heredan este video.
        </p>
      </section>

      <section ref={screensSectionRef} className="space-y-4 scroll-mt-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="text-sm font-semibold text-slate-800">
            Pantallas registradas · vista previa en tiempo real
          </h2>
          <div className="flex flex-wrap gap-2">
            <label className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar usuario o sede…"
                className="rounded-xl border border-slate-200 py-2 pl-8 pr-3 text-xs sm:w-52"
              />
            </label>
            <CustomSelect
              size="sm"
              className="min-w-[9.5rem] shrink-0 sm:min-w-[10.5rem]"
              options={CONN_FILTER_OPTIONS}
              value={connFilter}
              onChange={(v) => setConnFilter(String(v) as ConnFilter)}
              aria-label="Filtrar por estado de conexión"
            />
            <CustomSelect
              size="sm"
              className="min-w-[9.5rem] shrink-0 sm:min-w-[10.5rem]"
              options={VIDEO_FILTER_OPTIONS}
              value={videoFilter}
              onChange={(v) => setVideoFilter(String(v) as VideoFilter)}
              aria-label="Filtrar por origen del video"
            />
          </div>
        </div>

        {filteredScreens.length === 0 ? (
          <p className="text-sm text-slate-500">
            No hay pantallas que coincidan con los filtros. Crea usuarios con rol PANTALLA en
            administración de usuarios.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {pantallasPaginadas.map((row) => (
                <ScreenCard
                  key={row.usuario_id}
                  row={row}
                  token={token}
                  url={resolveScreenUrl(row)}
                  onUrlChange={(value) => setScreenUrlDraft(row.usuario_id, value)}
                  onUpdated={() => void reload(true)}
                />
              ))}
            </div>
            <ProduccionTablaPaginationBar
              total={totalPantallas}
              page={paginaSegura}
              pageSize={PAGE_SIZE}
              onPageChange={handleScreensPageChange}
              ariaLabel="Paginación de pantallas registradas"
              itemLabel="pantallas"
              className="flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between"
            />
          </>
        )}
      </section>
    </div>
  );
}