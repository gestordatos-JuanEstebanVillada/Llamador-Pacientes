import { motion } from "framer-motion";
import { History, Receipt } from "lucide-react";

import { formatVentanillaLabel } from "../../lib/formatVentanillaLabel";
import type { PantallaDigiturnoEstado } from "../../types";

const LIST_SPRING = { type: "spring" as const, stiffness: 320, damping: 28 };

/** Tarjeta compacta de Digiturno (solo historial; spotlight aparte). */
export function DigiturnoFloatingCard({ estado }: { estado: PantallaDigiturnoEstado | null }) {
  const ultimos = (estado?.ultimos_llamados ?? []).slice(0, 4);
  const enEspera = estado?.en_espera_count ?? 0;

  return (
    <div className="flex w-full flex-col">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Receipt className="h-4 w-4 text-[#E11D48]" aria-hidden />
          <span className="text-sm font-bold text-slate-800 sm:text-base">Digiturno</span>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">
          {enEspera} en espera
        </span>
      </div>

      <div className="mb-2 mt-3.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 sm:text-[11px]">
        <History className="h-3 w-3 shrink-0" aria-hidden />
        Últimos turnos llamados
      </div>

      {ultimos.length === 0 ? (
        <p className="text-xs text-slate-400">Sin turnos recientes.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {ultimos.map((u, i) => (
            <motion.li
              key={`${u.codigo_ficha}-${u.ventanilla_numero ?? i}-${i}`}
              layout
              transition={LIST_SPRING}
              className="flex items-center justify-between py-2"
            >
              <span className="text-sm font-extrabold text-[#E11D48] sm:text-base">{u.codigo_ficha}</span>
              <span className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 sm:text-sm">
                {formatVentanillaLabel(u.ventanilla_numero, u)}
              </span>
            </motion.li>
          ))}
        </ul>
      )}
    </div>
  );
}