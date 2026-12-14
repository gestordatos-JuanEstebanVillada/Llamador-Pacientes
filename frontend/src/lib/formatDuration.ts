/** Segundos → texto legible (ej. 45 seg, 18 min, 1 h 24 min). */
export function formatDurationSeconds(totalSec: number | null | undefined): string {
  if (totalSec == null || Number.isNaN(totalSec)) return "—";
  const s = Math.max(0, Math.round(totalSec));
  if (s < 60) return `${s} seg`;
  const totalMin = Math.floor(s / 60);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const rem = totalMin % 60;
  if (rem === 0) return `${h} h`;
  return `${h} h ${String(rem).padStart(2, "0")} min`;
}

/** Segundos → `X min Y seg` (o solo segundos si menos de 60). */
export function formatDurationMinutesSeconds(totalSec: number | null | undefined): string {
  if (totalSec == null || Number.isNaN(totalSec)) return "—";
  const s = Math.max(0, Math.round(totalSec));
  if (s < 60) return `${s} seg`;
  const min = Math.floor(s / 60);
  const rem = s % 60;
  if (rem === 0) return `${min} min`;
  return `${min} min ${rem} seg`;
}

/** Segundos → `Xh Ym` para KPIs de jornada / desconexión. */
export function formatDurationHoursMin(totalSec: number | null | undefined): string | null {
  if (totalSec == null || Number.isNaN(totalSec)) return null;
  const s = Math.max(0, Math.round(totalSec));
  if (s < 60) return `${s} seg`;
  const totalMin = Math.floor(s / 60);
  const h = Math.floor(totalMin / 60);
  const rem = totalMin % 60;
  if (h === 0) return `${totalMin} min`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}