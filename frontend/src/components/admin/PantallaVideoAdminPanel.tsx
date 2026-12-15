import { useCallback, useEffect, useMemo, useState } from "react";
import { Film, RotateCcw } from "lucide-react";
import toast from "react-hot-toast";

import { api } from "../../lib/api";
import { extractYoutubeVideoId } from "../../lib/youtube";
import type { PantallaVideoConfig } from "../../types";
import { PantallaInstitutionalPlayer } from "../pantalla/PantallaInstitutionalPlayer";

const EMPTY_CONFIG: PantallaVideoConfig = {
  tipo: "default",
  url: "",
  youtube_id: "",
  nombre_archivo: "",
  actualizado_en: "",
};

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

export function PantallaVideoAdminPanel({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [activeConfig, setActiveConfig] = useState<PantallaVideoConfig>(EMPTY_CONFIG);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const pendingYoutubeId = useMemo(() => extractYoutubeVideoId(youtubeUrl), [youtubeUrl]);
  const youtubeInvalid = youtubeUrl.trim().length > 0 && !pendingYoutubeId;

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = await api.pantalla.getVideoConfig();
      setActiveConfig(cfg);
      setYoutubeUrl(
        cfg.tipo === "youtube" && cfg.youtube_id
          ? `https://www.youtube.com/watch?v=${cfg.youtube_id}`
          : "",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar la configuración");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const displayConfig = previewConfig(activeConfig, pendingYoutubeId);

  const saveYoutube = async () => {
    if (!pendingYoutubeId) {
      toast.error("Pega un enlace de YouTube válido.");
      return;
    }
    setSaving(true);
    try {
      const cfg = await api.admin.setPantallaVideoYoutube(token, youtubeUrl.trim());
      setActiveConfig(cfg);
      toast.success("Video de YouTube publicado en las pantallas.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar el enlace");
    } finally {
      setSaving(false);
    }
  };

  const restoreDefault = async () => {
    setRestoring(true);
    try {
      const cfg = await api.admin.restorePantallaVideoDefault(token);
      setActiveConfig(cfg);
      setYoutubeUrl("");
      toast.success("Video institucional por defecto restaurado.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo restaurar");
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">Video de Pantalla</h1>
        <p className="text-sm text-slate-600">
          Publica un video de YouTube en{" "}
          <span className="font-medium">/pantalla/view</span>. Los cambios se propagan en vivo por
          WebSocket.
        </p>
      </header>

      {loading ? (
        <p className="text-sm text-slate-500">Cargando configuración actual…</p>
      ) : (
        <p className="text-xs text-slate-500">
          Activo:{" "}
          <span className="font-medium text-slate-700">
            {activeConfig.tipo === "default"
              ? "Video institucional por defecto (bundle local)"
              : `YouTube (${activeConfig.youtube_id})`}
          </span>
          {activeConfig.actualizado_en && activeConfig.actualizado_en !== "preview" ? (
            <> · actualizado {activeConfig.actualizado_en}</>
          ) : null}
        </p>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="space-y-4">
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Enlace de YouTube</span>
            <input
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... o https://youtu.be/..."
              className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
            />
          </label>
          {youtubeInvalid ? (
            <p className="text-xs text-red-600">El enlace no parece un video válido de YouTube.</p>
          ) : pendingYoutubeId ? (
            <p className="text-xs text-emerald-700">ID detectado: {pendingYoutubeId}</p>
          ) : null}
          <button
            type="button"
            disabled={saving || !pendingYoutubeId}
            onClick={() => void saveYoutube()}
            className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {saving ? "Guardando…" : "Guardar y publicar en pantalla"}
          </button>
        </div>
      </div>

      <p className="text-sm font-medium text-slate-700">Vista previa (misma proporción que la TV)</p>
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-black p-0 shadow-sm">
        <PantallaInstitutionalPlayer config={displayConfig} showLogo />
      </div>

      <button
        type="button"
        disabled={restoring}
        onClick={() => void restoreDefault()}
        className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:border-rose-300 hover:text-rose-700 disabled:opacity-50"
      >
        <RotateCcw className="h-4 w-4" />
        Restaurar video por defecto
      </button>

      <p className="flex items-start gap-2 text-xs text-slate-500">
        <Film className="mt-0.5 h-4 w-4 shrink-0" />
        La configuración se guarda en el servidor (archivo JSON local, sin Oracle). El video por
        defecto es el MP4 incluido en el frontend.
      </p>
    </div>
  );
}