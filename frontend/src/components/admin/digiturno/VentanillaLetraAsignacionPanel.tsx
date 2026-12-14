import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { ChevronDown, ChevronUp } from "lucide-react";
import toast from "react-hot-toast";

import { AdminLoader } from "../AdminLoader";
import { CustomSelect } from "../../ui/CustomSelect";
import { api } from "../../../lib/api";
import { LetrasCatalogoAsignacionSection } from "./LetrasCatalogoAsignacionSection";
import { ResumenAsignacionVentanillas } from "./ResumenAsignacionVentanillas";
import type {
  DigiturnoAsignacionResumen,
  DigiturnoAsignacionVentanillas,
  DigiturnoLetraMini,
  DigiturnoVentanillaAsignacion,
  Sala,
  Sede,
} from "../../../types";

const LIMITE_VISIBLE_LETRAS = 5;

export function VentanillaLetraAsignacionPanel({
  token,
  sedes,
  salas,
}: {
  token: string;
  sedes: Sede[];
  salas: Sala[];
}) {
  const location = useLocation();
  const navState = location.state as { sedeId?: number; salaId?: number } | null;
  const [sedeId, setSedeId] = useState<number | "">(navState?.sedeId ?? "");
  const [salaId, setSalaId] = useState<number | "">(navState?.salaId ?? "");
  const [data, setData] = useState<DigiturnoAsignacionVentanillas | null>(null);
  const [resumen, setResumen] = useState<DigiturnoAsignacionResumen | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingResumen, setLoadingResumen] = useState(false);
  const [dragLetra, setDragLetra] = useState<DigiturnoLetraMini | null>(null);
  const [dragOverVentanillaId, setDragOverVentanillaId] = useState<number | null>(null);
  const [highlightedVentanillaId, setHighlightedVentanillaId] = useState<number | null>(null);
  const [expandedVentanillas, setExpandedVentanillas] = useState<Record<number, boolean>>({});
  const ventanillaCardRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const salasFiltradas = useMemo(
    () => (sedeId === "" ? salas : salas.filter((s) => s.sede_id === sedeId)),
    [salas, sedeId],
  );

  const sedeLabel = useMemo(() => {
    if (sedeId === "") return "";
    return sedes.find((s) => s.id === sedeId)?.nombre ?? "";
  }, [sedes, sedeId]);

  const showResumen = salaId === "";

  const volverAlResumen = () => {
    setSalaId("");
    setHighlightedVentanillaId(null);
  };

  const reloadResumen = useCallback(async () => {
    if (!showResumen) {
      setResumen(null);
      return;
    }
    setLoadingResumen(true);
    try {
      const res = await api.digiturno.getAsignacionVentanillasResumen(
        token,
        sedeId === "" ? undefined : Number(sedeId),
      );
      setResumen(res);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar el resumen");
    } finally {
      setLoadingResumen(false);
    }
  }, [token, sedeId, showResumen]);

  const reload = useCallback(async () => {
    if (sedeId === "" || salaId === "") {
      setData(null);
      return;
    }
    setLoading(true);
    try {
      const res = await api.digiturno.getAsignacionVentanillas(token, Number(sedeId), Number(salaId));
      setData(res);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar la asignación");
    } finally {
      setLoading(false);
    }
  }, [token, sedeId, salaId]);

  useEffect(() => {
    if (salaId !== "" && sedeId === "") {
      const sala = salas.find((s) => s.id === salaId);
      if (sala?.sede_id) setSedeId(sala.sede_id);
    }
  }, [salaId, sedeId, salas]);

  useEffect(() => {
    if (showResumen) {
      void reloadResumen();
    }
  }, [showResumen, reloadResumen]);

  useEffect(() => {
    if (!showResumen) {
      void reload();
    }
  }, [showResumen, reload]);

  useEffect(() => {
    setExpandedVentanillas({});
  }, [sedeId, salaId]);

  const patchVentanilla = (ventanillaId: number, letras: DigiturnoLetraMini[]) => {
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        ventanillas: prev.ventanillas.map((v) =>
          v.id === ventanillaId ? { ...v, letras_asignadas: letras } : v,
        ),
      };
    });
  };

  const onDropLetra = async (ventanillaId: number, letra: DigiturnoLetraMini) => {
    const vent = data?.ventanillas.find((v) => v.id === ventanillaId);
    if (!vent) return;
    if (vent.letras_asignadas.some((l) => l.id === letra.id)) return;
    patchVentanilla(ventanillaId, [...vent.letras_asignadas, letra]);
    try {
      await api.digiturno.asignarLetrasVentanilla(token, ventanillaId, { letra_id: letra.id });
      toast.success(`${letra.letra} asignada a ventanilla ${vent.numero}`);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al asignar");
      await reload();
    }
  };

  const quitarLetra = async (ventanillaId: number, letra: DigiturnoLetraMini) => {
    const vent = data?.ventanillas.find((v) => v.id === ventanillaId);
    if (!vent) return;
    patchVentanilla(
      ventanillaId,
      vent.letras_asignadas.filter((l) => l.id !== letra.id),
    );
    try {
      await api.digiturno.quitarLetraVentanilla(token, ventanillaId, letra.id);
      toast.success(`Letra ${letra.letra} removida`);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
      await reload();
    }
  };

  const asignarTodas = async (ventanillaId: number) => {
    const ids = data?.letras_catalogo.map((l) => l.id) ?? [];
    if (!ids.length) return;
    try {
      await api.digiturno.asignarLetrasVentanilla(token, ventanillaId, { letra_ids: ids });
      toast.success("Todas las letras asignadas");
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    }
  };

  const limpiarVentanilla = async (ventanillaId: number) => {
    if (!window.confirm("¿Limpiar todas las letras de esta ventanilla?")) return;
    try {
      await api.digiturno.limpiarLetrasVentanilla(token, ventanillaId);
      toast.success("Asignaciones limpiadas");
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    }
  };

  const onConfigurarPiso = (nextSedeId: number, nextSalaId: number) => {
    setSedeId(nextSedeId);
    setSalaId(nextSalaId);
    setHighlightedVentanillaId(null);
  };

  const handleIrAAsignar = (nextSedeId: number, nextSalaId: number, ventanillaId?: number) => {
    setSedeId(nextSedeId);
    setSalaId(nextSalaId);
    setHighlightedVentanillaId(ventanillaId ?? null);
  };

  useEffect(() => {
    if (highlightedVentanillaId == null || loading || !data) return;

    let cancelled = false;
    const retryTimeouts: number[] = [];

    const tryScroll = (attempt: number) => {
      if (cancelled) return;
      const el = ventanillaCardRefs.current.get(highlightedVentanillaId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      if (attempt < 8) {
        retryTimeouts.push(window.setTimeout(() => tryScroll(attempt + 1), 80));
      }
    };
    tryScroll(0);

    const clearHighlight = window.setTimeout(() => {
      if (!cancelled) setHighlightedVentanillaId(null);
    }, 2500);

    return () => {
      cancelled = true;
      retryTimeouts.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(clearHighlight);
    };
  }, [highlightedVentanillaId, loading, data]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-slate-800">Asignación de atención por ventanilla</h2>
        <p className="mt-1 text-sm text-slate-500">
          Arrastre letras/EPS del catálogo hacia cada ventanilla. Una misma letra puede atender varias ventanillas.
        </p>
        {!showResumen && (
          <button
            type="button"
            onClick={volverAlResumen}
            className="mb-4 mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
          >
            ← Volver
          </button>
        )}
        <div className={`grid gap-3 md:grid-cols-2 ${showResumen ? "mt-4" : ""}`}>
          <label className="text-sm font-medium text-slate-700">
            Sede
            <CustomSelect
              className="mt-1"
              value={sedeId}
              placeholder="Todas las sedes"
              options={[
                { value: "", label: "Todas las sedes" },
                ...sedes.map((s) => ({ value: s.id, label: s.nombre })),
              ]}
              onChange={(v) => {
                setSedeId(v === "" ? "" : Number(v));
                setSalaId("");
              }}
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Piso / Sala
            <CustomSelect
              className="mt-1"
              value={salaId}
              placeholder="Selecciona piso o sala…"
              options={[
                { value: "", label: "Selecciona piso o sala…" },
                ...salasFiltradas.map((s) => ({ value: s.id, label: s.nombre })),
              ]}
              onChange={(v) => setSalaId(v === "" ? "" : Number(v))}
            />
          </label>
        </div>
      </div>

      {showResumen ? (
        <ResumenAsignacionVentanillas
          data={resumen}
          loading={loadingResumen}
          sedeLabel={sedeLabel}
          sedeId={sedeId}
          salaId={salaId}
          onConfigurarPiso={onConfigurarPiso}
          onIrAAsignar={handleIrAAsignar}
        />
      ) : (
        <>
          {loading && (
            <AdminLoader mensaje="Cargando configuración de ventanillas..." />
          )}

          {data && !loading && (
            <>
              <LetrasCatalogoAsignacionSection
                letras={data.letras_catalogo}
                resetKey={`${sedeId}-${salaId}`}
                onDragStart={setDragLetra}
                onDragEnd={() => setDragLetra(null)}
              />

              <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {data.ventanillas.map((v) => (
                  <VentanillaDropCard
                    key={v.id}
                    ventanilla={v}
                    highlighted={highlightedVentanillaId === v.id}
                    cardRef={(el) => {
                      if (el) ventanillaCardRefs.current.set(v.id, el);
                      else ventanillaCardRefs.current.delete(v.id);
                    }}
                    isDragOver={dragOverVentanillaId === v.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverVentanillaId(v.id);
                    }}
                    onDragLeave={() => setDragOverVentanillaId((id) => (id === v.id ? null : id))}
                    onDrop={() => {
                      setDragOverVentanillaId(null);
                      if (dragLetra) void onDropLetra(v.id, dragLetra);
                    }}
                    onQuitar={(letra) => void quitarLetra(v.id, letra)}
                    onTodas={() => void asignarTodas(v.id)}
                    onLimpiar={() => void limpiarVentanilla(v.id)}
                    expanded={Boolean(expandedVentanillas[v.id])}
                    onToggleExpanded={() =>
                      setExpandedVentanillas((prev) => ({
                        ...prev,
                        [v.id]: !prev[v.id],
                      }))
                    }
                  />
                ))}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

function VentanillaDropCard({
  ventanilla,
  highlighted,
  cardRef,
  isDragOver,
  onDragOver,
  onDragLeave,
  onDrop,
  onQuitar,
  onTodas,
  onLimpiar,
  expanded,
  onToggleExpanded,
}: {
  ventanilla: DigiturnoVentanillaAsignacion;
  highlighted?: boolean;
  cardRef?: (el: HTMLDivElement | null) => void;
  isDragOver: boolean;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: () => void;
  onQuitar: (letra: DigiturnoLetraMini) => void;
  onTodas: () => void;
  onLimpiar: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
}) {
  const letrasAsignadas = ventanilla.letras_asignadas;
  const count = letrasAsignadas.length;
  const letrasVisibles = expanded
    ? letrasAsignadas
    : letrasAsignadas.slice(0, LIMITE_VISIBLE_LETRAS);
  const ocultasCount = Math.max(0, count - LIMITE_VISIBLE_LETRAS);
  return (
    <motion.div
      ref={cardRef}
      layout
      id={`ventanilla-asignacion-${ventanilla.id}`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      className={`rounded-2xl border bg-white p-4 shadow-sm transition-all ${
        isDragOver
          ? "scale-[1.01] border-2 border-dashed border-[#E11D48] bg-rose-50/60 shadow-md"
          : highlighted
            ? "border-[#E11D48] bg-rose-50/40 ring-2 ring-[#E11D48]"
            : "border-slate-200"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-slate-900">Ventanilla {ventanilla.numero}</p>
          <p className="text-xs text-slate-500">
            {count} asignada{count === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onTodas}
            className="rounded-lg border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50"
          >
            + Todas
          </button>
          <button
            type="button"
            onClick={onLimpiar}
            className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
          >
            Limpiar
          </button>
        </div>
      </div>

      {isDragOver && (
        <p className="mt-2 text-xs font-medium text-[#E11D48]">Suelta aquí para asignar</p>
      )}

      <div className="mt-3 min-h-[4.5rem] space-y-2">
        {count === 0 && !isDragOver && (
          <div className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
            Arrastra aquí las letras que atiende esta ventanilla
          </div>
        )}
        {letrasVisibles.map((letra) => (
          <div
            key={letra.id}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-1.5"
          >
            <div className="min-w-0">
              <span className="font-bold text-[#E11D48]">{letra.letra}</span>
              <span className="ml-2 truncate text-sm text-slate-700">{letra.nombre_eps}</span>
            </div>
            <button
              type="button"
              onClick={() => onQuitar(letra)}
              className="ml-2 shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Quitar letra"
            >
              ×
            </button>
          </div>
        ))}
        {count > LIMITE_VISIBLE_LETRAS && (
          <button
            type="button"
            onClick={onToggleExpanded}
            className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50/60 hover:text-rose-700"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-4 w-4 shrink-0" aria-hidden />
                Mostrar menos (ver solo 5)
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
                Ver +{ocultasCount} más
              </>
            )}
          </button>
        )}
      </div>
    </motion.div>
  );
}