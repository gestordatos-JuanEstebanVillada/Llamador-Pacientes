import { etiquetaPrioridadTurno, turnoTieneDoblePrioridad } from "../../lib/digiturnoPrioridad";

export function PrioridadTurnoBadge({
  turno,
  className = "",
  prioritario = false,
}: {
  turno: {
    prioridad_nombre?: string | null;
    prioridad_etiqueta?: string | null;
    tiene_tiempo_limite?: boolean;
  };
  className?: string;
  prioritario?: boolean;
}) {
  const label = etiquetaPrioridadTurno(turno);
  const doble = turnoTieneDoblePrioridad(turno);
  const tone = prioritario
    ? "border border-red-200 bg-red-100 font-semibold text-red-800"
    : doble
      ? "border border-amber-200 bg-amber-50 text-amber-900"
      : "bg-rose-50 text-rose-700";
  return (
    <span
      className={`inline-flex max-w-full flex-wrap items-center rounded-full px-2 py-0.5 text-xs font-medium ${className} ${tone}`}
      title={label}
    >
      {label}
    </span>
  );
}