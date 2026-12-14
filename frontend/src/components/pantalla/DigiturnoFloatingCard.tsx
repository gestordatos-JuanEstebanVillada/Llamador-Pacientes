import { motion } from "framer-motion";
import { History, Receipt } from "lucide-react";

import { formatVentanillaLabel } from "../../lib/formatVentanillaLabel";
import type { PantallaDigiturnoEstado } from "../../types";

const LIST_SPRING = { type: "spring" as const, stiffness: 320, damping: 28 };

/** Tarjeta compacta de Digiturno (solo historial; spotlight aparte). */
export function DigiturnoFloatingCard({
  estado,
  sidebarCompact = false,
  sidebarPanel = false,
}: {
  estado: PantallaDigiturnoEstado | null;
  sidebarCompact?: boolean;
  /** Panel lateral 290px en modo Ambos + paciente llamado. */
  sidebarPanel?: boolean;
}) {
  const ultimos = (estado?.ultimos_llamados ?? []).slice(0, 4);
  const enEspera = estado?.en_espera_count ?? 0;

  if (sidebarCompact) {
    const titleClass = sidebarPanel ? "text-base font-bold text-slate-800" : "text-sm font-bold text-slate-800";
    const badgeClass = sidebarPanel
      ? "rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500"
      : "rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500";
    const iconClass = sidebarPanel ? "h-4 w-4" : "h-3.5 w-3.5";

    return (
      <div className="flex w-full flex-col">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <Receipt className={`${iconClass} text-[#E11D48]`} aria-hidden />
            <span className={titleClass}>Digiturno</span>
          </div>
          <span className={badgeClass}>{enEspera} en espera</span>
        </div>
        <p className="mb-1.5 mt-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Últimos turnos llamados
        </p>
        {ultimos.length === 0 ? (
          <p className="text-[11px] text-slate-400">Sin turnos recientes.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {ultimos.map((u, i) => (
              <motion.li
                key={`${u.codigo_ficha}-${u.ventanilla_numero ?? i}-${i}`}
                layout
                transition={LIST_SPRING}
                className="flex items-center justify-between py-1.5"
              >
                <span className="text-sm font-extrabold text-rose-600">{u.codigo_ficha}</span>
                <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {formatVentanillaLabel(u.ventanilla_numero, u)}
                </span>
              </motion.li>
            ))}
          </ul>
        )}
      </div>
    );
  }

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