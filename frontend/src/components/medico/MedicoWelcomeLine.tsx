import {
  medicoWelcomeDisplayName,
  shouldShowMedicoUsernamePill,
} from "../../lib/medicoWelcome";

interface MedicoWelcomeLineProps {
  medicoNombre?: string | null;
  username?: string | null;
  /** Texto opcional (ej. sede · sala · consultorio) en la misma fila. */
  locationSuffix?: string | null;
  className?: string;
}

export function MedicoWelcomeLine({
  medicoNombre,
  username,
  locationSuffix,
  className = "",
}: MedicoWelcomeLineProps) {
  const displayName = medicoWelcomeDisplayName(medicoNombre, username);
  const showPill = shouldShowMedicoUsernamePill(medicoNombre, username);
  const location = locationSuffix?.trim();

  return (
    <div className={`flex flex-wrap items-center gap-2 text-sm ${className}`.trim()}>
      <span className="text-slate-600 font-medium">
        Bienvenido,{" "}
        <strong className="font-semibold text-slate-800">{displayName}</strong>
      </span>
      {showPill && username ? (
        <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
          @{username}
        </span>
      ) : null}
      {location ? (
        <>
          <span className="text-slate-300" aria-hidden>
            ·
          </span>
          <span className="text-slate-500">{location}</span>
        </>
      ) : null}
    </div>
  );
}