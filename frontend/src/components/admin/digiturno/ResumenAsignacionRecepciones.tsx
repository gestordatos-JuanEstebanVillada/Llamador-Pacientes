import { motion } from "framer-motion";
import { ArrowRight, Building2, CheckCircle2, Layers, AlertCircle } from "lucide-react";

import { AdminLoader } from "../AdminLoader";
import type { DigiturnoAsignacionRecepcionesResumen, DigiturnoLetraMini } from "../../../types";
import { ListaItemsSalaColapsable, useSalasExpandidas } from "./salaListaColapsable";

const LIMITE_LETRAS_VISIBLE = 3;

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
      ? "border-emerald-200/80 bg-emerald-50/70"
      : accent === "amber"
        ? "border-amber-200/80 bg-amber-50/70"
        : "border-slate-200/80 bg-white";
  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${ring}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-bold text-slate-900">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

function LetraPill({ letra }: { letra: DigiturnoLetraMini }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-xs">
      <CheckCircle2 className="h-3 w-3 text-emerald-500" aria-hidden />
      <span className="font-bold text-[#E11D48]">{letra.letra}</span>
      <span className="max-w-[6rem] truncate text-slate-600">· {letra.nombre_eps}</span>
    </span>
  );
}

export function ResumenAsignacionRecepciones({
  data,
  loading,
  sedeLabel,
  sedeId,
  salaId,
  dragLetra,
  dragOverSalaId,
  onDragOverSala,
  onDragLeaveSala,
  onDropSala,
  onConfigurarPiso,
}: {
  data: DigiturnoAsignacionRecepcionesResumen | null;
  loading: boolean;
  sedeLabel: string;
  sedeId: number | "";
  salaId: number | "";
  dragLetra: DigiturnoLetraMini | null;
  dragOverSalaId: number | null;
  onDragOverSala: (salaId: number) => void;
  onDragLeaveSala: () => void;
  onDropSala: (sedeId: number, salaId: number) => void;
  onConfigurarPiso: (sedeId: number, salaId: number) => void;
}) {
  const { salasExpandidas, toggleExpandirSala, expandirSala } = useSalasExpandidas(sedeId, salaId);

  if (loading) {
    return (
      <AdminLoader variant="compact" mensaje="Cargando configuración de recepción..." subtitulo="" />
    );
  }
  if (!data) {
    return null;
  }

  const { totales, sedes } = data;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <motion.div layout className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Sedes activas" value={String(totales.total_sedes)} sub={sedeLabel || "Todas las sedes"} />
        <Kpi
          label="Pisos / salas"
          value={String(totales.total_salas)}
          sub={
            sedeLabel
              ? `${totales.total_salas === 1 ? "1 piso" : `${totales.total_salas} pisos`} en ${sedeLabel}`
              : "En sedes filtradas"
          }
        />
        <Kpi
          label="Con letras asignadas"
          value={String(totales.salas_con_letras)}
          sub="Salas listas para emitir fichas"
          accent="emerald"
        />
        <Kpi
          label="Sin letras asignadas"
          value={String(totales.salas_sin_letras)}
          sub="Pendientes por configurar"
          accent="amber"
        />
      </motion.div>

      <p className="text-xs text-slate-500">
        Catálogo global: {totales.total_letras_activas} letra(s)/EPS activos. Arrastra al piso/sala destino o usa
        Configurar piso para el detalle.
      </p>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {sedes.map((sede) => (
          <motion.article
            layout
            key={sede.sede_id}
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <h3 className="flex min-w-0 items-center gap-2 text-lg font-semibold text-slate-900">
                <Building2 className="h-5 w-5 shrink-0 text-rose-500" aria-hidden />
                <span className="truncate">{sede.sede_nombre}</span>
              </h3>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                {sede.salas.length} {sede.salas.length === 1 ? "piso/sala" : "pisos/salas"}
              </span>
            </div>

            <div className="mt-4">
              {sede.salas.length === 0 ? (
                <p className="text-sm text-slate-500">No hay pisos o salas activos en esta sede.</p>
              ) : (
                <ListaItemsSalaColapsable
                  items={sede.salas}
                  itemKey={(s) => s.sala_id}
                  estaExpandida={Boolean(salasExpandidas[`sede-${sede.sede_id}-salas`])}
                  onToggleExpand={() => toggleExpandirSala(`sede-${sede.sede_id}-salas`)}
                  onDragOverExpand={() => expandirSala(`sede-${sede.sede_id}-salas`)}
                  labelMas={(ocultos) =>
                    `Ver ${ocultos} ${ocultos === 1 ? "sala más" : "salas más"}`
                  }
                  renderItem={(sala) => {
                    const letras = sala.letras;
                    const visibles = letras.slice(0, LIMITE_LETRAS_VISIBLE);
                    const hayMas = letras.length > LIMITE_LETRAS_VISIBLE;
                    const isDragOver = dragOverSalaId === sala.sala_id && Boolean(dragLetra);
                    const tituloLetras = letras.map((l) => `${l.letra} · ${l.nombre_eps}`).join(" | ");

                    return (
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          onDragOverSala(sala.sala_id);
                        }}
                        onDragLeave={onDragLeaveSala}
                        onDrop={(e) => {
                          e.preventDefault();
                          onDragLeaveSala();
                          if (dragLetra) onDropSala(sede.sede_id, sala.sala_id);
                        }}
                        className={`rounded-xl border p-3 transition-all ${
                          isDragOver
                            ? "scale-[1.01] border-2 border-dashed border-[#E11D48] bg-rose-50/70"
                            : "border-slate-200/80 bg-slate-50/70"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-800">
                            <Layers className="h-4 w-4 shrink-0 text-rose-500" aria-hidden />
                            <span className="truncate">{sala.sala_nombre}</span>
                          </h4>
                          <button
                            type="button"
                            onClick={() => onConfigurarPiso(sede.sede_id, sala.sala_id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-[#E11D48] hover:bg-rose-100"
                          >
                            Configurar piso
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                          </button>
                        </div>

                        {isDragOver && (
                          <p className="mt-2 text-xs font-medium text-[#E11D48]">
                            Suelta aquí para habilitar la letra en esta sala
                          </p>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {letras.length === 0 ? (
                            <span className="inline-flex items-center gap-1 text-xs text-amber-700">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                              Sin letras asignadas
                            </span>
                          ) : (
                            <>
                              {visibles.map((l) => (
                                <LetraPill key={l.id} letra={l} />
                              ))}
                              {hayMas && (
                                <span
                                  className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700"
                                  title={tituloLetras}
                                >
                                  ...
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  }}
                />
              )}
            </div>
          </motion.article>
        ))}
      </div>

      {sedes.length === 0 && (
        <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
          No hay sedes o salas activas para mostrar.
        </p>
      )}
    </motion.div>
  );
}