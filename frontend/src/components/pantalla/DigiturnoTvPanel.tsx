import { type RefObject } from "react";
import { Receipt } from "lucide-react";
import { motion } from "framer-motion";

import { formatVentanillaLabel } from "../../lib/formatVentanillaLabel";
import type { PantallaDigiturnoEstado } from "../../types";

export function isDigiturnoLlamadoActivo(
  activo: PantallaDigiturnoEstado["llamado_activo"],
): activo is NonNullable<PantallaDigiturnoEstado["llamado_activo"]> {
  if (!activo?.fecha_expiracion_tv) return false;
  return Date.parse(activo.fecha_expiracion_tv) > Date.now();
}

const LIST_SPRING = { type: "spring" as const, stiffness: 320, damping: 28 };

/** Panel de facturación / Digiturno (sin video ni turno activo duplicado). */
export function DigiturnoTvPanel({
  estado,
  className = "",
  embedded = false,
  compact = false,
  title = "Digiturno",
  maxUltimos = 4,
  animated = false,
  listContainerRef,
  dynamicFill = false,
  soloDigiturnoTvLayout = false,
}: {
  estado: PantallaDigiturnoEstado | null;
  className?: string;
  embedded?: boolean;
  /** Filas y cabecera más compactas (pantalla TV en modo Ambos / Digiturno). */
  compact?: boolean;
  title?: string;
  maxUltimos?: number;
  animated?: boolean;
  listContainerRef?: RefObject<HTMLDivElement>;
  dynamicFill?: boolean;
  /** Pantalla completa solo Digiturno: filas algo más grandes y ancho completo. */
  soloDigiturnoTvLayout?: boolean;
}) {
  const ultimos = (estado?.ultimos_llamados ?? []).slice(0, maxUltimos);
  const enEspera = estado?.en_espera_count ?? 0;

  const ListItem = animated ? motion.li : "li";

  const soloTv = soloDigiturnoTvLayout && embedded && dynamicFill;
  const useCompact = embedded && compact && !soloTv;

  const titleClass = soloTv
    ? "text-base font-bold text-slate-800 sm:text-lg lg:text-xl"
    : useCompact
    ? "text-sm font-bold text-slate-800 sm:text-base lg:text-base xl:text-lg 2xl:text-xl"
    : embedded
      ? "text-base font-bold text-slate-800 sm:text-lg lg:text-xl 2xl:text-2xl"
      : "text-base font-bold text-slate-800";
  const badgeClass = soloTv
    ? "rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 sm:text-sm"
    : useCompact
      ? "rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600"
      : embedded
        ? "rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 sm:text-sm 2xl:text-base"
        : "rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600";
  const emptyClass = useCompact
    ? "text-center text-xs text-slate-400 sm:text-sm"
    : embedded
      ? "text-center text-xs text-slate-400 sm:text-sm 2xl:text-lg"
      : "text-xs text-slate-400";
  const fichaClass = soloTv
    ? "text-xl font-extrabold tabular-nums leading-none tracking-tight text-[#e11d48] sm:text-2xl lg:text-[1.7rem]"
    : useCompact
      ? "text-sm font-bold leading-tight text-rose-600 sm:text-base lg:text-base xl:text-lg 2xl:text-xl"
      : embedded
        ? "text-sm font-extrabold text-rose-600 sm:text-base lg:text-lg 2xl:text-2xl"
        : "text-lg font-extrabold text-rose-600";
  const ventanillaClass = soloTv
    ? "shrink-0 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-1.5 text-sm font-bold text-slate-800 sm:text-base lg:text-[1.05rem]"
    : useCompact
      ? "rounded-lg border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium leading-tight text-slate-600 2xl:text-sm"
      : embedded
        ? "rounded-md bg-slate-100 px-3 py-0.5 text-xs font-semibold text-slate-800 sm:text-sm lg:text-base 2xl:text-lg"
        : "rounded-md bg-slate-100 px-3 py-0.5 text-sm font-semibold text-slate-800";
  const headerWrapClass = soloTv
    ? "mb-3 flex shrink-0 items-center justify-between gap-3 sm:mb-3.5"
    : useCompact
      ? "mb-1.5 flex shrink-0 items-center justify-between gap-2 sm:mb-2"
      : "flex shrink-0 items-center justify-between gap-2";
  const rowClass = soloTv
    ? "flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200/75 bg-slate-50/80 px-4 py-3 sm:px-5 sm:py-3.5"
    : dynamicFill
      ? "flex items-center justify-between gap-2 py-1.5 sm:py-2 2xl:py-2.5"
      : useCompact
        ? "flex items-center justify-between gap-2 py-1 sm:py-1.5 2xl:py-2"
        : "flex items-center justify-between gap-3 py-1.5 sm:py-2";
  const listOverflow = dynamicFill || soloTv ? "overflow-hidden" : "overflow-y-auto";

  const body = (
    <>
      <div className={headerWrapClass}>
        <div className="flex min-w-0 items-center gap-2">
          <Receipt
            className={`shrink-0 text-rose-600 ${useCompact ? "h-4 w-4" : "h-4 w-4 sm:h-5 sm:w-5 2xl:h-6 2xl:w-6"}`}
            aria-hidden
          />
          <h2 className={titleClass}>{title}</h2>
        </div>
        <span className={badgeClass}>{enEspera} en espera</span>
      </div>

      {ultimos.length === 0 ? (
        <div
          className={`flex min-h-0 flex-1 flex-col items-center justify-center ${useCompact ? "" : "mt-3"}`}
        >
          <p className={emptyClass}>Sin turnos recientes.</p>
        </div>
      ) : (
        <div
          ref={listContainerRef}
          className={`flex min-h-0 flex-1 flex-col justify-start ${listOverflow} ${
            soloTv ? "gap-2.5 sm:gap-3" : useCompact ? "" : "mt-3"
          }`}
        >
          <ul
            className={
              soloTv
                ? "flex min-h-0 flex-1 flex-col gap-2.5 sm:gap-3"
                : "min-h-0 divide-y divide-slate-100"
            }
          >
            {ultimos.map((u, i) => (
              <ListItem
                key={`${u.codigo_ficha}-${i}`}
                data-call-row
                {...(animated ? { layout: true, transition: LIST_SPRING } : {})}
                className={rowClass}
              >
                <span className={fichaClass}>{u.codigo_ficha}</span>
                <span className={ventanillaClass}>
                  {formatVentanillaLabel(u.ventanilla_numero, u)}
                </span>
              </ListItem>
            ))}
          </ul>
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div className={`flex min-h-0 flex-1 flex-col ${className}`}>{body}</div>;
  }

  return (
    <div
      className={`flex min-h-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white px-6 py-4 shadow-sm ${className}`}
    >
      {body}
    </div>
  );
}