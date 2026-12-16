/** Catálogo «Tiempo limite / Tiempo límite» en recepción. */
export function esPrioridadTiempoLimite(nombre: string | null | undefined): boolean {
  const raw = (nombre ?? "").trim().toLowerCase().replace(/í/g, "i");
  return raw.includes("tiempo") && raw.includes("limit");
}

export function etiquetaDoblePrioridad(nombreBase: string): string {
  return `${nombreBase.trim()} + Tiempo límite`;
}

export function etiquetaPrioridadTurno(turno: {
  prioridad_nombre?: string | null;
  prioridad_etiqueta?: string | null;
}): string {
  return (
    turno.prioridad_etiqueta?.trim() ||
    turno.prioridad_nombre?.trim() ||
    "General"
  );
}

export function turnoTieneDoblePrioridad(turno: {
  tiene_tiempo_limite?: boolean;
  prioridad_etiqueta?: string | null;
  prioridad_nombre?: string | null;
}): boolean {
  if (turno.tiene_tiempo_limite) return true;
  return etiquetaPrioridadTurno(turno).includes("+ Tiempo límite");
}