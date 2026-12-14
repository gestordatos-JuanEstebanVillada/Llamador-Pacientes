import { motion } from "framer-motion";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Layers,
  LayoutGrid,
  AlertCircle,
} from "lucide-react";

import { AdminLoader } from "../AdminLoader";
import type { DigiturnoAsignacionResumen, DigiturnoLetraMini } from "../../../types";
import {
  ListaItemsSalaColapsable,
  salaKeyFor,
  useSalasExpandidas,
} from "./salaListaColapsable";

function Kpi({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: "emerald" | "amber" | "rose" | "slate";
}) {
  const ring =
    accent === "emerald"
      ? "border-emerald-100 bg-emerald-50/50"
      : accent === "amber"
        ? "border-amber-100 bg-amber-50/50"
        : accent === "rose"
          ? "border-rose-100 bg-rose-50/40"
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

export function ResumenAsignacionVentanillas({
  data,
  loading,
  sedeLabel,
  sedeId,
  salaId,
  onConfigurarPiso,
  onIrAAsignar,
}: {
  data: DigiturnoAsignacionResumen | null;
  loading: boolean;
  sedeLabel: string;
  sedeId: number | "";
  salaId: number | "";
  onConfigurarPiso: (sedeId: number, salaId: number) => void;
  onIrAAsignar: (sedeId: number, salaId: number, ventanillaId?: number) => void;
}) {
  const { salasExpandidas, toggleExpandirSala, expandirSala } = useSalasExpandidas(sedeId, salaId);

  if (loading) {
    return (
      <AdminLoader
        variant="compact"
        mensaje="Cargando configuración de ventanillas..."
        subtitulo=""
      />
    );
  }
  if (!data) {
    return null;
  }

  const { totales, sedes } = data;
  const salasEnVista = sedes.reduce((n, s) => n + s.salas.length, 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <motion.div layout className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="Pisos / salas activos"
          value={`${salasEnVista}`}
          sub={
            sedeLabel
              ? `${salasEnVista === 1 ? "1 piso" : `${salasEnVista} pisos`} en ${sedeLabel}`
              : `${totales.total_salas} en ${totales.total_sedes} sede(s)`
          }
          accent="slate"
        />
        <Kpi
          label="Ventanillas activas"
          value={String(totales.total_ventanillas)}
          sub={totales.total_ventanillas === 1 ? "1 ventanilla" : `${totales.total_ventanillas} ventanillas`}
        />
        <Kpi
          label="Con atención asignada"
          value={String(totales.ventanillas_configuradas)}
          sub="Al menos una letra/EPS"
          accent="emerald"
        />
        <Kpi
          label="Pendientes por asignar"
          value={String(totales.ventanillas_pendientes)}
          sub="Sin letras en ventanilla"
          accent="amber"
        />
      </motion.div>

      <p className="text-xs text-slate-500">
        Catálogo global: {totales.total_letras_activas} letra(s)/servicio(s) activos disponibles para asignar.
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
              <div className="flex flex-wrap items-center justify-end gap-2">
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {sede.salas.length} {sede.salas.length === 1 ? "piso" : "pisos"}
                </span>
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-[#E11D48]">
                  {sede.total_ventanillas}{" "}
                  {sede.total_ventanillas === 1 ? "ventanilla" : "ventanillas"}
                </span>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {sede.salas.map((sala) => (
                <div
                  key={sala.sala_id}
                  className="space-y-2.5 rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <motion.h4
                      layout
                      className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-800"
                    >
                      <Layers className="h-4 w-4 shrink-0 text-rose-500" aria-hidden />
                      <span className="truncate">{sala.sala_nombre}</span>
                      <span className="font-normal text-slate-500">
                        · {sala.total_ventanillas}{" "}
                        {sala.total_ventanillas === 1 ? "ventanilla" : "ventanillas"}
                      </span>
                    </motion.h4>
                    <button
                      type="button"
                      onClick={() => onConfigurarPiso(sede.sede_id, sala.sala_id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-[#E11D48] hover:bg-rose-100"
                    >
                      Configurar piso
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>

                  {sala.ventanillas.length === 0 ? (
                    <p className="text-sm text-slate-500">No hay ventanillas registradas en este piso.</p>
                  ) : (
                    <ListaItemsSalaColapsable
                      items={sala.ventanillas}
                      itemKey={(v) => v.id}
                      estaExpandida={Boolean(
                        salasExpandidas[salaKeyFor(sede.sede_id, sala.sala_id)],
                      )}
                      onToggleExpand={() =>
                        toggleExpandirSala(salaKeyFor(sede.sede_id, sala.sala_id))
                      }
                      onDragOverExpand={() =>
                        expandirSala(salaKeyFor(sede.sede_id, sala.sala_id))
                      }
                      labelMas={(ocultos) =>
                        `Ver ${ocultos} ${ocultos === 1 ? "ventanilla más" : "ventanillas más"}`
                      }
                      renderItem={(v) => {
                        const letras = v.letras;
                        const primera = letras[0];
                        const hayMas = letras.length >= 2;
                        const tituloCompleto = letras
                          .map((l) => `${l.letra} · ${l.nombre_eps}`)
                          .join(" | ");

                        return (
                          <motion.button
                            layout
                            type="button"
                            onClick={() => onIrAAsignar(sede.sede_id, sala.sala_id, v.id)}
                            className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-left transition-all hover:border-[#E11D48]/60 hover:bg-rose-50/30"
                          >
                            <span className="flex min-w-0 shrink-0 items-center gap-1.5 text-sm font-medium text-slate-800">
                              <LayoutGrid
                                className="h-3.5 w-3.5 shrink-0 text-slate-400"
                                aria-hidden
                              />
                              Ventanilla {v.numero}
                            </span>

                            <span className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
                              {letras.length === 0 ? (
                                <>
                                  <span className="inline-flex items-center gap-1 text-xs text-amber-700">
                                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                    Sin letras asignadas
                                  </span>
                                  <span className="hidden text-xs font-medium text-[#E11D48] group-hover:inline">
                                    + Asignar
                                  </span>
                                </>
                              ) : (
                                <span className="flex flex-wrap items-center justify-end gap-1.5">
                                  {primera && <LetraPill letra={primera} />}
                                  {hayMas && (
                                    <span
                                      className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700"
                                      title={tituloCompleto}
                                    >
                                      ...
                                    </span>
                                  )}
                                </span>
                              )}
                              <ArrowRight
                                className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-[#E11D48]"
                                aria-hidden
                              />
                            </span>
                          </motion.button>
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

      {sedes.length === 0 && (
        <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
          No hay sedes o salas activas para mostrar.
        </p>
      )}
    </motion.div>
  );
}