/** Texto del badge en favicon (1–9 o 9+). */
export function colaFaviconBadgeText(colaCount: number): string {
  if (colaCount <= 0) return "";
  if (colaCount >= 10) return "9+";
  return String(colaCount);
}