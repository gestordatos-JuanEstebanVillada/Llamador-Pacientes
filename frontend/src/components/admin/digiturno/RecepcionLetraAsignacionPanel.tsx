import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import toast from "react-hot-toast";

import { AdminLoader } from "../AdminLoader";
import { CustomSelect } from "../../ui/CustomSelect";
import { api } from "../../../lib/api";
import { buildAsignacionRecepcionesResumen } from "./buildAsignacionRecepcionesResumen";
import { LetrasCatalogoAsignacionSection } from "./LetrasCatalogoAsignacionSection";
import { RecepcionAdminSubnav } from "./RecepcionAdminSubnav";
import { ResumenAsignacionRecepciones } from "./ResumenAsignacionRecepciones";
import type {
  DigiturnoAsignacionRecepciones,
  DigiturnoAsignacionRecepcionesResumen,
  DigiturnoLetraMini,
  Sala,
  Sede,
} from "../../../types";

export function RecepcionLetraAsignacionPanel({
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
  const [data, setData] = useState<DigiturnoAsignacionRecepciones | null>(null);
  const [resumen, setResumen] = useState<DigiturnoAsignacionRecepcionesResumen | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingResumen, setLoadingResumen] = useState(false);
  const [dragLetra, setDragLetra] = useState<DigiturnoLetraMini | null>(null);
  const [dragOverSalaDestino, setDragOverSalaDestino] = useState(false);
  const [dragOverSalaResumenId, setDragOverSalaResumenId] = useState<number | null>(null);
  const [catalogoLetras, setCatalogoLetras] = useState<DigiturnoLetraMini[]>([]);

  const salasFiltradas = useMemo(
    () => (sedeId === "" ? salas : salas.filter((s) => s.sede_id === sedeId)),
    [salas, sedeId],
  );

  const sedeLabel = useMemo(() => {
    if (sedeId === "") return "";
    return sedes.find((s) => s.id === sedeId)?.nombre ?? "";
  }, [sedes, sedeId]);

  const showResumen = salaId === "";

  const salaNombreDestino = useMemo(() => {
    if (salaId === "") return "";
    return salasFiltradas.find((s) => s.id === salaId)?.nombre ?? "Sala";
  }, [salaId, salasFiltradas]);

  const letrasSalaDestino = useMemo(() => {
    if (!data) return [];
    const seen = new Map<number, DigiturnoLetraMini>();
    for (const puesto of data.recepciones) {
      for (const letra of puesto.letras_asignadas) {
        seen.set(letra.id, letra);
      }
    }
    return [...seen.values()].sort((a, b) => a.letra.localeCompare(b.letra, "es"));
  }, [data]);

  const volverAlResumen = () => {
    setSalaId("");
  };

  const reloadResumen = useCallback(async () => {
    if (!showResumen) {
      setResumen(null);
      return;
    }
    setLoadingResumen(true);
    try {
      const [puestos, letras] = await Promise.all([
        api.digiturno.listRecepciones(token, {
          sedeId: sedeId === "" ? undefined : Number(sedeId),
          soloActivas: true,
        }),
        api.digiturno.listLetras(token, { soloActivas: true }),
      ]);
      setCatalogoLetras(
        letras.map((l) => ({ id: l.id, letra: l.letra, nombre_eps: l.nombre_eps })),
      );
      setResumen(
        buildAsignacionRecepcionesResumen(sedes, salas, puestos, letras.length, sedeId),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar el resumen");
    } finally {
      setLoadingResumen(false);
    }
  }, [token, sedeId, showResumen, sedes, salas]);

  const reload = useCallback(async () => {
    if (sedeId === "" || salaId === "") {
      setData(null);
      return;
    }
    setLoading(true);
    try {
      const res = await api.digiturno.getAsignacionRecepciones(token, Number(sedeId), Number(salaId));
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

  const onDropLetraEnSala = async (targetSalaId: number, letra: DigiturnoLetraMini) => {
    const salaRow = resumen?.sedes
      .flatMap((s) => s.salas)
      .find((s) => s.sala_id === targetSalaId);
    if (salaRow?.letras.some((l) => l.id === letra.id)) return;
    try {
      await api.digiturno.asignarLetraSalaRecepcion(token, targetSalaId, { letra_id: letra.id });
      const nombre = salaRow?.sala_nombre ?? "sala";
      toast.success(`${letra.letra} habilitada en ${nombre}`);
      await reloadResumen();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al asignar");
      await reloadResumen();
    }
  };

  const onDropLetraSalaDestino = async (letra: DigiturnoLetraMini) => {
    if (salaId === "") return;
    if (letrasSalaDestino.some((l) => l.id === letra.id)) return;
    try {
      await api.digiturno.asignarLetraSalaRecepcion(token, Number(salaId), { letra_id: letra.id });
      toast.success(`${letra.letra} habilitada en ${salaNombreDestino}`);
      await reload();
      await reloadResumen();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al asignar");
      await reload();
    }
  };

  const quitarLetraSalaDestino = async (letra: DigiturnoLetraMini) => {
    if (salaId === "") return;
    try {
      await api.digiturno.quitarLetraSalaRecepcion(token, Number(salaId), letra.id);
      toast.success(`Letra ${letra.letra} removida de la sala`);
      await reload();
      await reloadResumen();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
      await reload();
    }
  };

  const asignarTodasSalaDestino = async () => {
    if (salaId === "") return;
    const ids = data?.letras_catalogo.map((l) => l.id) ?? [];
    if (!ids.length) return;
    try {
      await api.digiturno.asignarLetraSalaRecepcion(token, Number(salaId), { letra_ids: ids });
      toast.success("Todas las letras asignadas a la sala");
      await reload();
      await reloadResumen();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    }
  };

  const limpiarSalaDestino = async () => {
    if (salaId === "") return;
    if (!window.confirm(`¿Limpiar todas las letras de «${salaNombreDestino}»?`)) return;
    try {
      await api.digiturno.limpiarLetrasSalaRecepcion(token, Number(salaId));
      toast.success("Asignaciones de sala limpiadas");
      await reload();
      await reloadResumen();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    }
  };

  const onConfigurarPiso = (nextSedeId: number, nextSalaId: number) => {
    setSedeId(nextSedeId);
    setSalaId(nextSalaId);
  };

  return (
    <div className="space-y-6 p-6">
      <RecepcionAdminSubnav />
      <div>
        <h2 className="text-2xl font-semibold text-slate-800">Recepción por piso / sala</h2>
        <p className="mt-1 text-sm text-slate-500">
          Define qué letras/EPS puede emitir Recepción hacia cada Piso / Sala de cada sede.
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
        <>
          <LetrasCatalogoAsignacionSection
            letras={catalogoLetras}
            resetKey={`resumen-${sedeId}`}
            onDragStart={setDragLetra}
            onDragEnd={() => setDragLetra(null)}
          />
          <ResumenAsignacionRecepciones
            data={resumen}
            loading={loadingResumen}
            sedeLabel={sedeLabel}
            sedeId={sedeId}
            salaId={salaId}
            dragLetra={dragLetra}
            dragOverSalaId={dragOverSalaResumenId}
            onDragOverSala={setDragOverSalaResumenId}
            onDragLeaveSala={() => setDragOverSalaResumenId(null)}
            onDropSala={(_sedeId, targetSalaId) => {
              setDragOverSalaResumenId(null);
              if (dragLetra) void onDropLetraEnSala(targetSalaId, dragLetra);
            }}
            onConfigurarPiso={onConfigurarPiso}
          />
        </>
      ) : (
        <>
          {loading && (
            <AdminLoader mensaje="Cargando configuración de recepción..." />
          )}

          {data && !loading && (
            <>
              <LetrasCatalogoAsignacionSection
                letras={data.letras_catalogo}
                resetKey={`${sedeId}-${salaId}`}
                onDragStart={setDragLetra}
                onDragEnd={() => setDragLetra(null)}
              />

              <SalaDestinoLetrasCard
                salaNombre={salaNombreDestino}
                letras={letrasSalaDestino}
                isDragOver={dragOverSalaDestino}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverSalaDestino(true);
                }}
                onDragLeave={() => setDragOverSalaDestino(false)}
                onDrop={() => {
                  setDragOverSalaDestino(false);
                  if (dragLetra) void onDropLetraSalaDestino(dragLetra);
                }}
                onQuitar={(letra) => void quitarLetraSalaDestino(letra)}
                onTodas={() => void asignarTodasSalaDestino()}
                onLimpiar={() => void limpiarSalaDestino()}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

function SalaDestinoLetrasCard({
  salaNombre,
  letras,
  isDragOver,
  onDragOver,
  onDragLeave,
  onDrop,
  onQuitar,
  onTodas,
  onLimpiar,
}: {
  salaNombre: string;
  letras: DigiturnoLetraMini[];
  isDragOver: boolean;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: () => void;
  onQuitar: (letra: DigiturnoLetraMini) => void;
  onTodas: () => void;
  onLimpiar: () => void;
}) {
  const count = letras.length;
  return (
    <motion.div
      layout
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      className={`rounded-2xl border-2 bg-white p-5 shadow-sm transition-all ${
        isDragOver
          ? "scale-[1.005] border-dashed border-[#E11D48] bg-rose-50/70"
          : "border-rose-200/80"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-600">Sala / Piso destino</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{salaNombre}</p>
          <p className="mt-1 text-xs text-slate-500">
            {count} letra{count === 1 ? "" : "s"} habilitada{count === 1 ? "" : "s"} para fichas en recepción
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
        <p className="mt-2 text-sm font-medium text-[#E11D48]">Suelta aquí para habilitar la letra en esta sala</p>
      )}
      <div className="mt-4 flex min-h-[4rem] flex-wrap gap-2">
        {count === 0 && !isDragOver && (
          <div className="w-full rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-sm text-slate-500">
            Arrastra letras del catálogo para definir qué EPS puede emitirse hacia esta sala desde recepción
          </div>
        )}
        {letras.map((letra) => (
          <div
            key={letra.id}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
          >
            <div className="min-w-0">
              <span className="font-bold text-[#E11D48]">{letra.letra}</span>
              <p className="truncate text-xs text-slate-600">{letra.nombre_eps}</p>
            </div>
            <button
              type="button"
              onClick={() => onQuitar(letra)}
              className="shrink-0 rounded-lg px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-rose-600"
              aria-label={`Quitar ${letra.letra}`}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </motion.div>
  );
}