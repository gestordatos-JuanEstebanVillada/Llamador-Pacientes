import { primeraRutaPermitidaGestor } from "./adminModules";
import type { Rol } from "../types";

/** Ruta principal del usuario según rol (con config opcional de médico/pantalla). */
export function getDefaultRouteByRole(
  rol: Rol,
  hasMedicoConfig = false,
  hasPantallaConfig = false,
): string {
  switch (rol) {
    case "RECEPCION":
      return "/recepcion";
    case "FACTURACION":
    case "AUTORIZACIONES":
      return "/facturacion";
    case "MEDICO":
      return hasMedicoConfig ? "/medico/call" : "/medico/setup";
    case "PANTALLA":
      return hasPantallaConfig ? "/pantalla/view" : "/pantalla/setup";
    case "ADMIN":
    case "GESTOR":
      return "/admin";
    default:
      return "/login";
  }
}

export function routeAfterLogin(rol: Rol, modulosPermitidos?: string[]): string {
  if (rol === "GESTOR" && modulosPermitidos?.length) {
    const adminRoute = primeraRutaPermitidaGestor(modulosPermitidos);
    if (adminRoute) return adminRoute;
  }
  return getDefaultRouteByRole(rol, false, false);
}

export function defaultRouteForSession(
  rol: Rol | null,
  hasMedicoConfig: boolean,
  hasPantallaConfig: boolean,
): string {
  if (!rol) return "/login";
  return getDefaultRouteByRole(rol, hasMedicoConfig, hasPantallaConfig);
}
