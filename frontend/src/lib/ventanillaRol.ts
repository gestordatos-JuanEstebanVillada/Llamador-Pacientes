/** Roles de staff en `/facturacion` (informes separados por área). */
export type VentanillaAreaRol = "FACTURACION" | "AUTORIZACIONES";

export function rolNormalizado(rol: string | null | undefined): string {
  return (rol ?? "").trim().toUpperCase();
}

export function esRolAutorizaciones(rol: string | null | undefined): boolean {
  return rolNormalizado(rol) === "AUTORIZACIONES";
}

export function esRolFacturacion(rol: string | null | undefined): boolean {
  return rolNormalizado(rol) === "FACTURACION";
}

export function etiquetaModuloOperativo(rol: string | null | undefined): string {
  if (esRolAutorizaciones(rol)) return "Autorizaciones";
  if (esRolFacturacion(rol)) return "Facturación";
  return rol?.trim() || "—";
}

export function tituloAtencionVentanilla(facturadorRol: string | null | undefined): string {
  return esRolAutorizaciones(facturadorRol)
    ? "Llamado y Atención en Autorizaciones"
    : "Llamado y Atención en Facturación";
}

export function etiquetaAtencionOperador(
  facturadorRol: string | null | undefined,
  operadorLabel: string,
): string {
  const base = esRolAutorizaciones(facturadorRol) ? "Atención Autorizaciones" : "Atención Facturación";
  return `${base} (${operadorLabel})`;
}