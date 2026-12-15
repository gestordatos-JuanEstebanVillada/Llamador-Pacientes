import { useEffect } from "react";

import type { PacienteDigiturnoConsulta } from "../../types";
import { PacienteConsultaCncitPanel } from "./PacienteConsultaCncitPanel";

export function CncitPacienteModal({
  data,
  onClose,
  subtitle = "Verifique los datos antes de generar la ficha.",
  primaryLabel = "Aceptar y continuar",
}: {
  data: PacienteDigiturnoConsulta;
  onClose: () => void;
  subtitle?: string;
  primaryLabel?: string;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cncit-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="flex gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-lg text-emerald-600">
              ✓
            </span>
            <div>
              <h3 id="cncit-modal-title" className="text-base font-semibold text-slate-900">
                Paciente encontrado en agenda (CNCIT)
              </h3>
              <p className="text-xs text-slate-500">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>
        <div className="px-5 py-4 pt-0">
          <PacienteConsultaCncitPanel data={data} showTopDivider={false} />
        </div>
        <div className="border-t border-gray-100 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-[#E11D48] py-3 font-semibold text-white hover:bg-rose-700"
          >
            {primaryLabel}
          </button>
        </div>
      </div>
    </div>
  );
}