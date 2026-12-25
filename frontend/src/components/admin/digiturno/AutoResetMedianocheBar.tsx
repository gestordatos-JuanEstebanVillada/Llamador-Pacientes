import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Moon } from "lucide-react";

import { ApiHttpError, api } from "../../../lib/api";
import { formatDigiturnoDateTimeSecondsBogota } from "../../../lib/dateBogota";
import type { DigiturnoAutoResetConfig } from "../../../types";

function formatUltimoReset(cfg: DigiturnoAutoResetConfig): string {
  if (!cfg.ultimo_reset_ts) return "";
  const cuando = formatDigiturnoDateTimeSecondsBogota(cfg.ultimo_reset_ts);
  const n = cfg.ultimo_reset_cantidad;
  return `Último reinicio: ${cuando} (${n} ${n === 1 ? "ventanilla" : "ventanillas"})`;
}

export function AutoResetMedianocheBar({
  token,
  canEdit,
  onActivoChange,
}: {
  token: string;
  canEdit: boolean;
  onActivoChange?: (activo: boolean) => void;
}) {
  const [cfg, setCfg] = useState<DigiturnoAutoResetConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.digiturno.getAutoResetConfig(token);
      setCfg(data);
      onActivoChange?.(data.activo);
    } catch {
      /* lectura opcional si falla red */
    } finally {
      setLoading(false);
    }
  }, [token, onActivoChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const onToggle = async (next: boolean) => {
    if (!canEdit || saving || !cfg) return;
    const prev = cfg;
    setCfg({ ...cfg, activo: next });
    setSaving(true);
    try {
      const data = await api.digiturno.putAutoResetConfig(token, { activo: next });
      setCfg(data);
      onActivoChange?.(data.activo);
      toast.success(next ? "Desactivación a medianoche activada" : "Desactivación a medianoche desactivada");
    } catch (err) {
      setCfg(prev);
      const msg =
        err instanceof ApiHttpError
          ? err.message
          : err instanceof Error
            ? err.message
            : "No se pudo guardar";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !cfg) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm animate-pulse h-20" />
    );
  }

  if (!cfg) return null;

  const ultimo = cfg.activo ? formatUltimoReset(cfg) : "";

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Moon className="h-4 w-4 shrink-0 text-rose-500" aria-hidden />
            <h3 className="text-sm font-semibold text-slate-900">Desactivar AUTO a medianoche</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-600">
              Todas las sedes
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {cfg.activo ? (
              <>
                Activo · A las 00:00 (America/Bogota) se apagarán todos los llamados automáticos activos
                y sus tiempos guardados se conservarán. Este interruptor permanecerá encendido.
              </>
            ) : (
              <>
                Inactivo · Los llamados automáticos encendidos permanecerán activos día tras día hasta
                desactivarlos manualmente.
              </>
            )}
          </p>
          {ultimo ? (
            <p className="mt-1 text-[11px] text-slate-500">{ultimo}</p>
          ) : null}
        </div>
        <label
          className={`inline-flex shrink-0 cursor-pointer items-center gap-2 select-none ${
            !canEdit || saving ? "cursor-not-allowed opacity-70" : ""
          }`}
        >
          <span className="text-xs font-medium text-slate-600">
            {saving ? "Guardando…" : cfg.activo ? "ON" : "OFF"}
          </span>
          <span className="relative inline-flex h-6 w-11">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={cfg.activo}
              disabled={!canEdit || saving}
              onChange={(e) => void onToggle(e.target.checked)}
            />
            <span className="absolute inset-0 rounded-full bg-gray-200 transition peer-checked:bg-rose-600 peer-disabled:opacity-60" />
            <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
          </span>
        </label>
      </div>
    </div>
  );
}