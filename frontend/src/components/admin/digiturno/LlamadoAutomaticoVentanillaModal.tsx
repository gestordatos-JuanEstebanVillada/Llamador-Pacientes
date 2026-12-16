import { useEffect, useMemo, useState } from "react";

import { Modal } from "../Modal";
import type { DigiturnoVentanilla, Sala, Sede } from "../../../types";
import { formatLlamadoAutomaticoTiempo } from "../../../lib/formatLlamadoAutomaticoLabel";

type Unidad = "segundos" | "minutos";

function valorInicialUnidad(segundos: number): Unidad {
  return segundos >= 60 && segundos % 60 === 0 ? "minutos" : "segundos";
}

function valorInicialCantidad(segundos: number, unidad: Unidad): number {
  if (unidad === "minutos") return Math.max(1, Math.floor(segundos / 60));
  return Math.max(3, segundos);
}

export function LlamadoAutomaticoVentanillaModal({
  open,
  ventanilla,
  sedes,
  salas,
  saving,
  onCancel,
  onSave,
}: {
  open: boolean;
  ventanilla: DigiturnoVentanilla | null;
  sedes: Sede[];
  salas: Sala[];
  saving: boolean;
  onCancel: () => void;
  onSave: (tiempoEsperaSegundos: number) => void;
}) {
  const baseSeg = ventanilla?.tiempo_espera_segundos ?? 15;
  const [unidad, setUnidad] = useState<Unidad>("segundos");
  const [cantidad, setCantidad] = useState(15);

  useEffect(() => {
    if (!open || !ventanilla) return;
    const u = valorInicialUnidad(baseSeg);
    setUnidad(u);
    setCantidad(valorInicialCantidad(baseSeg, u));
  }, [open, ventanilla, baseSeg]);

  const segundosNormalizados = useMemo(() => {
    const n = Number(cantidad);
    if (!Number.isFinite(n)) return 0;
    const raw = unidad === "minutos" ? Math.round(n) * 60 : Math.round(n);
    return raw;
  }, [cantidad, unidad]);

  const minPermitido = unidad === "minutos" ? 1 : 3;
  const valido = segundosNormalizados >= 3;

  const sedeNombre = useMemo(() => {
    if (!ventanilla) return "";
    const sala = salas.find((s) => s.id === ventanilla.sala_id);
    return sedes.find((s) => s.id === sala?.sede_id)?.nombre ?? "";
  }, [ventanilla, salas, sedes]);

  const salaNombre = useMemo(() => {
    if (!ventanilla) return "";
    return salas.find((s) => s.id === ventanilla.sala_id)?.nombre ?? "";
  }, [ventanilla, salas]);

  if (!ventanilla) return null;

  const nombreVentanilla = `Ventanilla ${ventanilla.numero}`;

  return (
    <Modal
      open={open}
      title={`Llamado automático · ${nombreVentanilla}`}
      onClose={onCancel}
      saving={saving}
      submitLabel="Guardar y activar"
      onSubmit={(e) => {
        e.preventDefault();
        if (valido) onSave(segundosNormalizados);
      }}
    >
      <p className="text-sm text-slate-500">
        {sedeNombre}
        {sedeNombre && salaNombre ? " · " : ""}
        {salaNombre}
      </p>

      <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
        Cada ficha en cola esperará este tiempo antes del llamado automático al televisor (sin iniciar
        la atención), tanto si llega con la ventanilla libre como al terminar la ficha anterior. El
        facturador puede usar «Llamar ahora» si el paciente ya está en el módulo.
      </p>

      <div className="mt-5 space-y-3">
        <label className="block text-sm font-medium text-slate-700">
          Tiempo entre fichas
          <input
            type="number"
            min={minPermitido}
            value={cantidad}
            onChange={(e) => setCantidad(Number(e.target.value))}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
        </label>

        <div className="flex flex-wrap gap-2">
          {(["segundos", "minutos"] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => {
                setUnidad(u);
                if (u === "minutos" && cantidad < 1) setCantidad(1);
                if (u === "segundos" && cantidad < 3) setCantidad(15);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                unidad === u
                  ? "bg-rose-600 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {u === "segundos" ? "Segundos" : "Minutos"}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { label: "10s", seg: 10 },
            { label: "15s", seg: 15 },
            { label: "30s", seg: 30 },
            { label: "1 min", seg: 60 },
          ].map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => {
                if (q.seg >= 60 && q.seg % 60 === 0) {
                  setUnidad("minutos");
                  setCantidad(q.seg / 60);
                } else {
                  setUnidad("segundos");
                  setCantidad(q.seg);
                }
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              {q.label}
            </button>
          ))}
        </div>

        {valido ? (
          <p className="text-xs text-slate-500">
            Vista previa: <span className="font-medium text-slate-700">{formatLlamadoAutomaticoTiempo(segundosNormalizados)}</span>
          </p>
        ) : (
          <p className="text-xs text-red-600">El tiempo mínimo es 3 segundos.</p>
        )}
      </div>

    </Modal>
  );
}