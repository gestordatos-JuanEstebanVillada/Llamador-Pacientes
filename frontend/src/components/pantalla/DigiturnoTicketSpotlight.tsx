import { AnimatePresence, motion } from "framer-motion";

import { etiquetaTurnoVentanillaDigiturno } from "../../lib/digiturnoTurnoVentanillaLabel";
import { formatVentanillaLabel } from "../../lib/formatVentanillaLabel";

export const DIGITURNO_SPOTLIGHT_MS = 5_500;

export type DigiturnoSpotlightTurno = {
  eventKey: string;
  codigo_ficha: string;
  ventanilla_numero: string;
  rellamado: boolean;
  rol_llamado?: string | null;
};

const CENTER_SPRING = { type: "spring" as const, stiffness: 340, damping: 24 };
/** Tarjeta de turno activo (overlay centrado o panel lateral junto al llamador médico). */
export function DigiturnoCallingTicket({
  turno,
  variant = "overlay",
}: {
  turno: DigiturnoSpotlightTurno;
  variant?: "overlay" | "sidebar";
}) {
  const tituloTurno = etiquetaTurnoVentanillaDigiturno(turno.rol_llamado);
  if (variant === "sidebar") {
    return (
      <div className="w-full overflow-hidden rounded-2xl border-2 border-rose-500/80 bg-white p-4 text-center shadow-lg">
        <div className="mb-2 flex items-center justify-between gap-1 border-b border-rose-100 pb-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-600 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-600" />
            </span>
            <span className="truncate text-[9px] font-extrabold uppercase tracking-wide text-rose-600">
              {tituloTurno}
            </span>
          </div>
          <span className="shrink-0 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
            {turno.rellamado ? "Re-llamado" : "Llamando ahora"}
          </span>
        </div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Ficha</p>
        <p className="my-1 text-4xl font-black leading-none text-rose-600">{turno.codigo_ficha}</p>
        <div className="my-2 border-t border-dashed border-slate-200" />
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Diríjase a</p>
        <p className="mt-1.5 inline-block rounded-xl bg-rose-600 px-4 py-1.5 text-sm font-bold text-white">
          {formatVentanillaLabel(turno.ventanilla_numero)}
        </p>
        <motion.div
          key={turno.eventKey}
          className="mt-3 h-1 origin-left rounded-full bg-rose-600"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: DIGITURNO_SPOTLIGHT_MS / 1000, ease: "linear" }}
        />
      </div>
    );
  }

  const fichaClass =
    "mt-1 text-7xl font-black leading-none tracking-tight text-[#E11D48] sm:text-8xl";
  const ventanillaClass =
    "rounded-2xl bg-[#E11D48] px-8 py-3 text-2xl font-extrabold tracking-tight text-white shadow-lg shadow-rose-600/25 sm:text-3xl";

  return (
    <div className="w-full max-w-md overflow-hidden rounded-3xl border-2 border-rose-200 bg-white shadow-[0_28px_70px_rgba(225,29,72,0.20)] sm:max-w-lg">
      <div className="flex items-center justify-between border-b border-rose-100 bg-rose-50/90 px-4 py-2.5 sm:px-6 sm:py-3">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#E11D48] opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#E11D48]" />
          </span>
          <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#E11D48] sm:text-xs">
            {tituloTurno}
          </span>
        </div>
        <span className="rounded-full bg-[#E11D48] px-2.5 py-0.5 text-[10px] font-bold uppercase text-white sm:text-xs">
          {turno.rellamado ? "Re-llamado" : "Llamando ahora"}
        </span>
      </div>

      <div className="px-5 pt-4 text-center sm:px-8 sm:pt-6 sm:pb-5">
        <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-slate-400 sm:text-xs">Ficha</p>
        <p className={fichaClass}>{turno.codigo_ficha}</p>
      </div>

      <div className="relative border-t-2 border-dashed border-slate-200">
        <span className="absolute -left-3.5 top-1/2 h-7 w-7 -translate-y-1/2 rounded-full border border-slate-200/70 bg-[#F8FAFC]" />
        <span className="absolute -right-3.5 top-1/2 h-7 w-7 -translate-y-1/2 rounded-full border border-slate-200/70 bg-[#F8FAFC]" />
      </div>

      <div className="flex flex-col items-center justify-center bg-slate-50/70 px-5 py-4 sm:px-8 sm:py-5">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400 sm:text-[11px]">
          Diríjase a
        </p>
        <span className={ventanillaClass}>{formatVentanillaLabel(turno.ventanilla_numero)}</span>
      </div>

      <motion.div
        key={turno.eventKey}
        className="h-1.5 origin-left bg-[#E11D48]"
        initial={{ scaleX: 1 }}
        animate={{ scaleX: 0 }}
        transition={{ duration: DIGITURNO_SPOTLIGHT_MS / 1000, ease: "linear" }}
      />
    </div>
  );
}

/** Pase de turno protagonista (~5.5s) tras ding-dong de Digiturno. */
export function DigiturnoTicketSpotlight({ turno }: { turno: DigiturnoSpotlightTurno | null }) {
  return (
    <AnimatePresence>
      {turno ? (
        <motion.div
          key={turno.eventKey}
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-slate-900/25 p-6 backdrop-blur-md transition-opacity duration-300"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.72, y: 45, rotate: -1.5 }}
            animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: 20 }}
            transition={CENTER_SPRING}
            className="w-full max-w-md px-2"
          >
            <DigiturnoCallingTicket turno={turno} variant="overlay" />
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}