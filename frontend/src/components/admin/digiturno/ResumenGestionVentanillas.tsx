import { useEffect, useMemo } from "react";

import {
  ListaItemsSalaColapsable,
  salaKeyFor,
  useSalasExpandidas,
} from "./salaListaColapsable";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Building2,
  Layers,
  LayoutGrid,
  Pencil,
  Trash2,
  UserCheck,
  UserX,
} from "lucide-react";

import type { DigiturnoVentanilla, Sala, Sede } from "../../../types";
import { formatLlamadoAutomaticoPill } from "../../../lib/formatLlamadoAutomaticoLabel";
import { AutoResetMedianocheBar } from "./AutoResetMedianocheBar";

function SwitchAutoCompact({
  checked,
  onChange,
  ventanillaId,
}: {
  checked: boolean;
  ventanillaId: number;
  onChange: (next: boolean) => void;
}) {
  const id = `vent-auto-${ventanillaId}`;
  return (
    <label htmlFor={id} className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 select-none">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Auto</span>
      <span className="relative inline-flex h-5 w-9">
        <input
          id={id}
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="absolute inset-0 rounded-full bg-gray-200 transition peer-checked:bg-rose-600" />
        <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
      </span>
    </label>
  );
}

function Kpi({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: "emerald" | "amber" | "slate";
}) {
  const ring =
    accent === "emerald"
      ? "border-emerald-100 bg-emerald-50/50"
      : accent === "amber"
        ? "border-amber-100 bg-amber-50/50"
        : "border-slate-200/80 bg-white";
  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${ring}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-bold text-slate-900">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

function ventanillaOcupada(v: DigiturnoVentanilla): boolean {
  if (v.ocupada === true) return true;
  if (v.ocupada === false) return false;
  return Boolean((v.username ?? v.usuario_actual_username ?? v.usuario_nombre)?.trim());
}

function etiquetaFacturador(v: DigiturnoVentanilla): string {
  const login = (v.username ?? v.usuario_actual_username ?? "").trim();
  const nombre = (v.usuario_nombre ?? login).trim();
  if (!nombre && !login) return "";
  if (!login || nombre.toLowerCase() === login.toLowerCase()) {
    return login ? `@${login}` : nombre;
  }
  return `${nombre} (@${login})`;
}

function badgeConexionVentanilla(v: DigiturnoVentanilla) {
  const ocup = ventanillaOcupada(v);
  if (!ocup) return <span className="shrink-0 text-slate-500">Libre</span>;
  const label = etiquetaFacturador(v);
  if (v.en_pausa) {
    return (
      <span className="inline-flex max-w-[min(100%,14rem)] shrink-0 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden />
        <span className="truncate">
          En pausa · {label}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex max-w-[min(100%,14rem)] shrink-0 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-900">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden />
      <span className="truncate">{label}</span>
    </span>
  );
}

export function ResumenGestionVentanillas({
  token,
  canEditAutoReset,
  onAutoResetActivoChange,
  sedes,
  salas,
  ventanillas,
  sedeId,
  salaId,
  onGestionarPiso,
  onEditVentanilla,
  onDeleteVentanilla,
  onActivarLlamadoAutomatico,
  onDesactivarLlamadoAutomatico,
  onEditarLlamadoAutomatico,
  onVerTodosLosPisos,
  expandSalaPulse,
  autoResetGlobalActivo,
}: {
  token: string;
  canEditAutoReset: boolean;
  onAutoResetActivoChange?: (activo: boolean) => void;
  sedes: Sede[];
  salas: Sala[];
  ventanillas: DigiturnoVentanilla[];
  sedeId: number | "";
  salaId: number | "";
  onGestionarPiso: (sedeId: number, salaId: number) => void;
  onEditVentanilla: (v: DigiturnoVentanilla) => void;
  onDeleteVentanilla: (v: DigiturnoVentanilla) => void;
  onActivarLlamadoAutomatico: (v: DigiturnoVentanilla) => void;
  onDesactivarLlamadoAutomatico: (v: DigiturnoVentanilla) => void;
  onEditarLlamadoAutomatico: (v: DigiturnoVentanilla) => void;
  onVerTodosLosPisos: () => void;
  /** Al crear ventanilla, despliega la sala destino. */
  expandSalaPulse?: { key: string } | null;
  /** Switch global «Desactivar AUTO a medianoche» (tooltip en badge Auto). */
  autoResetGlobalActivo?: boolean;
}) {
  const { salasExpandidas, toggleExpandirSala, expandirSala } = useSalasExpandidas(sedeId, salaId);

  useEffect(() => {
    if (expandSalaPulse?.key) expandirSala(expandSalaPulse.key);
  }, [expandSalaPulse, expandirSala]);
  const salasEnAlcance = useMemo(() => {
    let scoped = sedeId === "" ? salas : salas.filter((s) => s.sede_id === sedeId);
    scoped = scoped.filter((s) => s.activo);
    if (salaId !== "") {
      scoped = scoped.filter((s) => s.id === salaId);
    }
    return scoped;
  }, [salas, sedeId, salaId]);

  const activas = useMemo(() => ventanillas.filter((v) => v.activo), [ventanillas]);

  const porSede = useMemo(() => {
    const sedeIds = new Set(salasEnAlcance.map((s) => s.sede_id));
    const sedesOrdenadas =
      sedeId !== ""
        ? sedes.filter((s) => s.id === sedeId)
        : sedes.filter((s) => sedeIds.has(s.id));

    return sedesOrdenadas.map((sede) => {
      const salasDeSede = salasEnAlcance.filter((s) => s.sede_id === sede.id);
      const pisos = salasDeSede.map((sala) => {
        const vs = activas
          .filter((v) => v.sala_id === sala.id)
          .sort((a, b) => a.numero.localeCompare(b.numero, undefined, { numeric: true }));
        const ocupadas = vs.filter(ventanillaOcupada).length;
        return {
          sala,
          ventanillas: vs,
          ocupadas,
          libres: vs.length - ocupadas,
        };
      });
      const totalVentanillas = pisos.reduce((n, p) => n + p.ventanillas.length, 0);
      return {
        sede,
        pisos,
        totalVentanillas,
      };
    });
  }, [activas, salasEnAlcance, sedeId, sedes]);

  const totales = useMemo(() => {
    const salaIds = new Set(salasEnAlcance.map((s) => s.id));
    const enAlcance = activas.filter((v) => salaIds.has(v.sala_id));
    const ocup = enAlcance.filter(ventanillaOcupada).length;
    return {
      salas: salasEnAlcance.length,
      ventanillas: enAlcance.length,
      ocupadas: ocup,
      libres: enAlcance.length - ocup,
    };
  }, [activas, salasEnAlcance]);

  const sedeLabel =
    sedeId === "" ? `${sedes.length} sede(s)` : sedes.find((s) => s.id === sedeId)?.nombre ?? "";

  const salaFiltrada = salaId !== "" ? salas.find((s) => s.id === salaId) : null;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {salaFiltrada && (
        <button
          type="button"
          onClick={onVerTodosLosPisos}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-1.5 text-xs font-medium text-[#E11D48] hover:bg-rose-50"
        >
          Mostrando: {salaFiltrada.nombre}
          <span className="text-slate-400">·</span>
          Ver todos los pisos
        </button>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Salas / pisos"
          value={String(totales.salas)}
          sub={
            sedeId === ""
              ? `${totales.salas} en el alcance actual`
              : `${totales.salas === 1 ? "1 piso" : `${totales.salas} pisos`} en ${sedeLabel}`
          }
        />
        <Kpi label="Total ventanillas" value={String(totales.ventanillas)} sub="Activas registradas" />
        <Kpi
          label="Ocupadas (en turno)"
          value={String(totales.ocupadas)}
          sub="Con facturador asignado"
          accent="emerald"
        />
        <Kpi label="Libres" value={String(totales.libres)} sub="Sin facturador ahora" accent="amber" />
      </div>

      <AutoResetMedianocheBar
        token={token}
        canEdit={canEditAutoReset}
        onActivoChange={onAutoResetActivoChange}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {porSede.map(({ sede, pisos, totalVentanillas }) => (
          <motion.article
            layout
            key={sede.id}
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <h3 className="flex min-w-0 items-center gap-2 text-lg font-semibold text-slate-900">
                <Building2 className="h-5 w-5 shrink-0 text-rose-500" aria-hidden />
                <span className="truncate">{sede.nombre}</span>
              </h3>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {pisos.length} {pisos.length === 1 ? "piso" : "pisos"}
                </span>
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-[#E11D48]">
                  {totalVentanillas}{" "}
                  {totalVentanillas === 1 ? "ventanilla" : "ventanillas"}
                </span>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {pisos.map(({ sala, ventanillas: vs, ocupadas, libres }) => (
                <div
                  key={sala.id}
                  className="space-y-2.5 rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                        <Layers className="h-4 w-4 shrink-0 text-rose-500" aria-hidden />
                        <span className="truncate">{sala.nombre}</span>
                      </h4>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                        <UserCheck className="h-3 w-3" aria-hidden />
                        Ocupadas: {ocupadas}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        <UserX className="h-3 w-3" aria-hidden />
                        Libres: {libres}
                      </span>
                    </div>
                    {salaId === "" && (
                      <button
                        type="button"
                        onClick={() => onGestionarPiso(sede.id, sala.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-[#E11D48] hover:bg-rose-100"
                      >
                        Gestionar piso
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    )}
                  </div>

                  {vs.length === 0 ? (
                    <p className="text-sm text-slate-500">No hay ventanillas activas en este piso.</p>
                  ) : (
                    <ListaItemsSalaColapsable
                      items={vs}
                      itemKey={(v) => v.id}
                      estaExpandida={Boolean(salasExpandidas[salaKeyFor(sede.id, sala.id)])}
                      onToggleExpand={() => toggleExpandirSala(salaKeyFor(sede.id, sala.id))}
                      labelMas={(ocultos) =>
                        `Ver ${ocultos} ${ocultos === 1 ? "ventanilla más" : "ventanillas más"}`
                      }
                      renderItem={(v) => {
                        const ocup = ventanillaOcupada(v);
                        return (
                          <div className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-sm">
                            <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                            <span className="min-w-0 flex-1 font-medium text-slate-800">
                              Ventanilla {v.numero}
                            </span>
                            <span className="text-slate-400">·</span>
                            {ocup ? badgeConexionVentanilla(v) : <span className="shrink-0 text-slate-500">Libre</span>}
                            <SwitchAutoCompact
                              ventanillaId={v.id}
                              checked={Boolean(v.llamado_automatico)}
                              onChange={(next) => {
                                if (next) onActivarLlamadoAutomatico(v);
                                else onDesactivarLlamadoAutomatico(v);
                              }}
                            />
                            {v.llamado_automatico ? (
                              <button
                                type="button"
                                title={
                                  autoResetGlobalActivo
                                    ? "Se desactivará automáticamente a las 00:00 (America/Bogota)"
                                    : undefined
                                }
                                onClick={() => onEditarLlamadoAutomatico(v)}
                                className="shrink-0 rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-900 hover:bg-violet-100"
                              >
                                {formatLlamadoAutomaticoPill(v.tiempo_espera_segundos ?? 15)}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => onEditVentanilla(v)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-50 hover:text-[#E11D48]"
                              aria-label={`Editar ventanilla ${v.numero}`}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteVentanilla(v)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-50 hover:text-red-600"
                              aria-label={`Eliminar ventanilla ${v.numero}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          </div>
                        );
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          </motion.article>
        ))}
      </div>

      {porSede.length === 0 && (
        <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
          No hay sedes o salas activas en el alcance seleccionado.
        </p>
      )}
    </motion.div>
  );
}