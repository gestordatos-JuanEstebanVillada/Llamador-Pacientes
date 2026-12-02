import { History, Receipt } from "lucide-react";
import { motion } from "framer-motion";

import { formatVentanillaLabel } from "../../lib/formatVentanillaLabel";
import type { PantallaDigiturnoEstado } from "../../types";

export function isDigiturnoLlamadoActivo(
  activo: PantallaDigiturnoEstado["llamado_activo"],
): activo is NonNullable<PantallaDigiturnoEstado["llamado_activo"]> {
  if (!activo?.fecha_expiracion_tv) return false;
  return Date.parse(activo.fecha_expiracion_tv) > Date.now();
}

const CARD_SHELL =
  "flex min-h-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/60 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)]";

const LIST_SPRING = { type: "spring" as const, stiffness: 320, damping: 28 };

/** Panel de facturación / Digiturno (sin video ni turno activo duplicado). */
export function DigiturnoTvPanel({
  estado,
  className = "",
  embedded = false,
  title = "Digiturno",
  maxUltimos = 4,
  animated = false,
}: {
  estado: PantallaDigiturnoEstado | null;
  className?: string;
  embedded?: boolean;
  title?: string;
  maxUltimos?: number;
  animated?: boolean;
}) {
  const ultimos = (estado?.ultimos_llamados ?? []).slice(0, maxUltimos);
  const enEspera = estado?.en_espera_count ?? 0;

  const ListItem = animated ? motion.li : "li";

  const body = (
    <>
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-[#E11D48]" aria-hidden />
          <h2 className="text-base font-bold text-slate-800">{title}</h2>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
          {enEspera} en espera
        </span>
      </div>

      <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="mb-1.5 flex items-center gap-2 text-slate-600">
          <History className="h-3.5 w-3.5 text-[#E11D48]" aria-hidden />
          <span className="text-[11px] font-semibold uppercase tracking-wide">Últimos turnos llamados</span>
        </div>
        {ultimos.length === 0 ? (
          <p className="text-xs text-slate-400">Sin turnos recientes.</p>
        ) : (
          <ul className="divide-y divide-slate-100 overflow-hidden">
            {ultimos.map((u, i) => (
              <ListItem
                key={`${u.codigo_ficha}-${i}`}
                {...(animated ? { layout: true, transition: LIST_SPRING } : {})}
                className="flex items-center justify-between py-1.5"
              >
                <span className="text-lg font-extrabold text-[#E11D48]">{u.codigo_ficha}</span>
                <span className="rounded-md bg-slate-100 px-3 py-0.5 text-sm font-semibold text-slate-800">
                  {formatVentanillaLabel(u.ventanilla_numero, u)}
                </span>
              </ListItem>
            ))}
          </ul>
        )}
      </div>
    </>
  );

  if (embedded) {
    return <div className={`flex min-h-0 flex-col ${className}`}>{body}</div>;
  }

  return <div className={`${CARD_SHELL} px-6 py-4 ${className}`}>{body}</div>;
}