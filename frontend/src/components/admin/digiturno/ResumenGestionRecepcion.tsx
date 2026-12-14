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

import type { DigiturnoRecepcionPuesto, Sala, Sede } from "../../../types";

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

function recepcionOcupada(r: DigiturnoRecepcionPuesto): boolean {
  if (r.ocupada != null) return r.ocupada;
  return Boolean(r.usuario_actual_username?.trim());
}

export function ResumenGestionRecepcion({
  sedes,
  salas,
  recepciones,
  sedeId,
  salaId,
  onGestionarPisoAsignacion,
  onEditRecepcion,
  onDeleteRecepcion,
  onVerTodosLosPisos,
  expandSalaPulse,
}: {
  sedes: Sede[];
  salas: Sala[];
  recepciones: DigiturnoRecepcionPuesto[];
  sedeId: number | "";
  salaId: number | "";
  onGestionarPisoAsignacion: (sedeId: number, salaId: number) => void;
  onEditRecepcion: (r: DigiturnoRecepcionPuesto) => void;
  onDeleteRecepcion: (r: DigiturnoRecepcionPuesto) => void;
  onVerTodosLosPisos: () => void;
  expandSalaPulse?: { key: string } | null;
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

  const activas = useMemo(() => recepciones.filter((r) => r.activo), [recepciones]);

  const porSede = useMemo(() => {
    const sedeIds = new Set(salasEnAlcance.map((s) => s.sede_id));
    const sedesOrdenadas =
      sedeId !== ""
        ? sedes.filter((s) => s.id === sedeId)
        : sedes.filter((s) => sedeIds.has(s.id));

    return sedesOrdenadas.map((sede) => {
      const salasDeSede = salasEnAlcance.filter((s) => s.sede_id === sede.id);
      const pisos = salasDeSede.map((sala) => {
        const ps = activas
          .filter((r) => r.sala_id === sala.id)
          .sort((a, b) => a.nombre.localeCompare(b.nombre, undefined, { numeric: true }));
        const ocupadas = ps.filter(recepcionOcupada).length;
        return {
          sala,
          recepciones: ps,
          ocupadas,
          libres: ps.length - ocupadas,
        };
      });
      const totalRecepciones = pisos.reduce((n, p) => n + p.recepciones.length, 0);
      return {
        sede,
        pisos,
        totalRecepciones,
      };
    });
  }, [activas, salasEnAlcance, sedeId, sedes]);

  const totales = useMemo(() => {
    const salaIds = new Set(salasEnAlcance.map((s) => s.id));
    const enAlcance = activas.filter((r) => salaIds.has(r.sala_id));
    const ocup = enAlcance.filter(recepcionOcupada).length;
    return {
      salas: salasEnAlcance.length,
      recepciones: enAlcance.length,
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
        <Kpi
          label="Total recepciones"
          value={String(totales.recepciones)}
          sub="Activas registradas"
        />
        <Kpi
          label="Ocupadas (en turno)"
          value={String(totales.ocupadas)}
          sub="Con recepcionista asignado"
          accent="emerald"
        />
        <Kpi
          label="Libres"
          value={String(totales.libres)}
          sub="Sin recepcionista ahora"
          accent="amber"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {porSede.map(({ sede, pisos, totalRecepciones }) => (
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
                  {totalRecepciones}{" "}
                  {totalRecepciones === 1 ? "recepción" : "recepciones"}
                </span>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {pisos.map(({ sala, recepciones: ps, ocupadas, libres }) => (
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
                    <button
                      type="button"
                      onClick={() => onGestionarPisoAsignacion(sede.id, sala.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-[#E11D48] hover:bg-rose-100"
                    >
                      Gestionar piso
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>

                  {ps.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No hay recepciones activas en este piso.
                    </p>
                  ) : (
                    <ListaItemsSalaColapsable
                      items={ps}
                      itemKey={(r) => r.id}
                      estaExpandida={Boolean(salasExpandidas[salaKeyFor(sede.id, sala.id)])}
                      onToggleExpand={() => toggleExpandirSala(salaKeyFor(sede.id, sala.id))}
                      labelMas={(ocultos) =>
                        `Ver ${ocultos} ${ocultos === 1 ? "recepción más" : "recepciones más"}`
                      }
                      renderItem={(r) => {
                        const ocup = recepcionOcupada(r);
                        return (
                          <div className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-sm">
                            <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                            <span className="min-w-0 flex-1 font-medium text-slate-800">{r.nombre}</span>
                            <span className="text-slate-400">·</span>
                            <span
                              className={
                                ocup ? "shrink-0 font-medium text-emerald-700" : "shrink-0 text-slate-500"
                              }
                            >
                              {ocup ? r.usuario_actual_username : "Libre"}
                            </span>
                            <button
                              type="button"
                              onClick={() => onEditRecepcion(r)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-50 hover:text-[#E11D48]"
                              aria-label={`Editar ${r.nombre}`}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteRecepcion(r)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-50 hover:text-red-600"
                              aria-label={`Eliminar ${r.nombre}`}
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