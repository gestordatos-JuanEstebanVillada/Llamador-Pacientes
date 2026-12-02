import { AnimatePresence, motion } from "framer-motion";

import { formatVentanillaLabel } from "../../lib/formatVentanillaLabel";

export const DIGITURNO_SPOTLIGHT_MS = 5_500;

export type DigiturnoSpotlightTurno = {
  eventKey: string;
  codigo_ficha: string;
  ventanilla_numero: string;
  rellamado: boolean;
};

const CENTER_SPRING = { type: "spring" as const, stiffness: 340, damping: 24 };
const COMPACT_SPRING = { type: "spring" as const, stiffness: 320, damping: 26 };

function TicketCard({
  turno,
  compact,
}: {
  turno: DigiturnoSpotlightTurno;
  compact: boolean;
}) {
  const fichaClass = compact
    ? "text-5xl font-black tracking-tight text-[#E11D48]"
    : "mt-1 text-7xl font-black leading-none tracking-tight text-[#E11D48] sm:text-8xl";
  const ventanillaClass = compact
    ? "rounded-xl bg-[#E11D48] px-5 py-2 text-lg font-extrabold text-white shadow-lg shadow-rose-600/25"
    : "rounded-2xl bg-[#E11D48] px-8 py-3 text-2xl font-extrabold tracking-tight text-white shadow-lg shadow-rose-600/25 sm:text-3xl";

  return (
    <div
      className={`overflow-hidden rounded-3xl border-2 border-rose-200 bg-white shadow-[0_28px_70px_rgba(225,29,72,0.20)] ${
        compact ? "w-full" : "w-full max-w-md sm:max-w-lg"
      }`}
    >
      <div className="flex items-center justify-between border-b border-rose-100 bg-rose-50/90 px-4 py-2.5 sm:px-6 sm:py-3">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#E11D48] opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#E11D48]" />
          </span>
          <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#E11D48] sm:text-xs">
            Turno de facturación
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
export function DigiturnoTicketSpotlight({
  turno,
  compact,
}: {
  turno: DigiturnoSpotlightTurno | null;
  compact: boolean;
}) {
  return (
    <AnimatePresence>
      {turno ? (
        compact ? (
          <motion.div
            key={turno.eventKey}
            className="pointer-events-none fixed bottom-8 right-8 z-40 w-[340px]"
            initial={{ opacity: 0, y: 60, scale: 0.85 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.9, x: 40 }}
            transition={COMPACT_SPRING}
          >
            <TicketCard turno={turno} compact />
          </motion.div>
        ) : (
          <motion.div
            key={turno.eventKey}
            className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-slate-900/15 p-6 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.72, y: 45, rotate: -1.5 }}
              animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.85, x: 140, y: -30 }}
              transition={CENTER_SPRING}
              className="w-full max-w-lg px-2"
            >
              <TicketCard turno={turno} compact={false} />
            </motion.div>
          </motion.div>
        )
      ) : null}
    </AnimatePresence>
  );
}