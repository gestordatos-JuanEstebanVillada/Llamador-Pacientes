export type AdminLoaderVariant = "page" | "section" | "compact";

export interface AdminLoaderProps {
  mensaje?: string;
  subtitulo?: string;
  variant?: AdminLoaderVariant;
  className?: string;
}

const variantClass: Record<AdminLoaderVariant, string> = {
  page: "min-h-[62vh] w-full flex flex-col items-center justify-center p-8",
  section: "min-h-[260px] w-full flex flex-col items-center justify-center p-6",
  compact: "py-10 w-full flex flex-col items-center justify-center",
};

function EcgIcon() {
  return (
    <svg
      viewBox="0 0 48 32"
      className="h-8 w-11"
      aria-hidden
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        className="admin-ecg-line"
        d="M2 16 H10 L13 16 L15 8 L18 24 L21 12 L24 20 L27 16 H46"
        stroke="#e11d48"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M38 6 V12 M35 9 H41"
        stroke="#e11d48"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.85"
      />
    </svg>
  );
}

export function AdminLoader({
  mensaje = "Cargando información...",
  subtitulo = "Sincronizando datos del sistema, por favor espera...",
  variant = "page",
  className = "",
}: AdminLoaderProps) {
  return (
    <div
      className={`${variantClass[variant]} ${className}`.trim()}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="relative flex items-center justify-center">
        <span
          className="absolute h-20 w-20 rounded-full bg-rose-400/20 animate-ping"
          style={{ animationDuration: "2.8s" }}
          aria-hidden
        />
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-100 bg-rose-50/90 shadow-sm">
          <EcgIcon />
        </div>
      </div>
      <p className="mt-4 text-sm font-semibold tracking-tight text-slate-800">{mensaje}</p>
      {subtitulo ? (
        <p className="mt-1 max-w-xs text-center text-xs text-slate-400">{subtitulo}</p>
      ) : null}
      <div className="mt-3 flex items-center gap-1.5" aria-hidden>
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-bounce [animation-delay:-0.3s]" />
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-bounce [animation-delay:-0.15s]" />
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-bounce" />
      </div>
    </div>
  );
}