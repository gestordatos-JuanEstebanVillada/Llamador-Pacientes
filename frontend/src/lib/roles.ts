import type { Rol } from "../types";

/** Usuarios que operan el panel `/facturacion` (sin contar ADMIN). */
export function esRolPanelFacturacion(rol: Rol | string | null | undefined): boolean {
  return rol === "FACTURACION" || rol === "AUTORIZACIONES";
}

/** Rutas `/facturacion` (incluye ADMIN para supervisión). */
export function puedeAccederFacturacion(rol: Rol | string | null | undefined): boolean {
  return rol === "FACTURACION" || rol === "AUTORIZACIONES" || rol === "ADMIN";
}