/** Encabezado de tarjeta de llamado en pantalla TV (solo etiqueta visual). */
export function etiquetaTurnoVentanillaDigiturno(rolLlamado?: string | null): string {
  if (rolLlamado?.trim().toUpperCase() === "AUTORIZACIONES") {
    return "TURNO DE AUTORIZACIÓN";
  }
  return "TURNO DE FACTURACIÓN";
}