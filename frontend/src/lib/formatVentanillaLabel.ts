export type VentanillaLabelSource = {
  ventanilla_nombre?: string | null;
  ventanilla?: string | null;
  ventanilla_numero?: string | null;
};

/** Etiqueta legible en TV: siempre "Ventanilla N", nunca solo el número. */
export function formatVentanillaLabel(
  raw?: string | number | null,
  item?: VentanillaLabelSource,
): string {
  const v =
    item?.ventanilla_nombre ??
    item?.ventanilla ??
    item?.ventanilla_numero ??
    raw;
  if (v === null || v === undefined || String(v).trim() === "") return "Ventanilla";
  const s = String(v).trim();
  if (/ventanilla/i.test(s)) return s;
  return `Ventanilla ${s}`;
}