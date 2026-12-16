/** Etiqueta compacta para tiempo de llamado automático (ej. `15s`, `2 min`, `1m 30s`). */
export function formatLlamadoAutomaticoTiempo(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  if (s < 60) return `${s}s`;
  const min = Math.floor(s / 60);
  const rest = s % 60;
  if (rest === 0) return min === 1 ? "1 min" : `${min} min`;
  return `${min}m ${rest}s`;
}

export function formatLlamadoAutomaticoPill(segundos: number): string {
  return `Auto · ${formatLlamadoAutomaticoTiempo(segundos)}`;
}