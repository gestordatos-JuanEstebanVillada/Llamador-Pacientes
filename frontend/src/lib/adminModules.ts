export type AdminSistema = "LLAMADOR" | "DIGITURNO";

export interface AdminModuleDef {
  modulo_key: string;
  nombre: string;
  sistema: AdminSistema;
  categoria: string;
  ruta: string;
}

const CHILD_PARENT: Record<string, string> = {
  "trazabilidad-resumen": "trazabilidad",
  "trazabilidad-pacientes": "trazabilidad",
  "ventanillas-gestion": "ventanillas",
  "ventanillas-asignacion": "ventanillas",
};

/** Espejo de backend/app/auth/admin_modules.py */
export const ADMIN_MODULE_CATALOG: AdminModuleDef[] = [
  { modulo_key: "dashboard", nombre: "Dashboard", sistema: "LLAMADOR", categoria: "Módulos", ruta: "/admin/dashboard" },
  { modulo_key: "sedes", nombre: "Sedes", sistema: "LLAMADOR", categoria: "Gestión clínica", ruta: "/admin/sedes" },
  { modulo_key: "salas", nombre: "Salas", sistema: "LLAMADOR", categoria: "Gestión clínica", ruta: "/admin/salas" },
  { modulo_key: "consultorios", nombre: "Consultorios", sistema: "LLAMADOR", categoria: "Gestión clínica", ruta: "/admin/consultorios" },
  { modulo_key: "pantallas", nombre: "Pantallas", sistema: "LLAMADOR", categoria: "Dispositivos", ruta: "/admin/pantallas" },
  { modulo_key: "pantalla_video", nombre: "Video de Pantalla", sistema: "LLAMADOR", categoria: "Dispositivos", ruta: "/admin/pantalla-video" },
  { modulo_key: "usuarios", nombre: "Usuarios", sistema: "LLAMADOR", categoria: "Control de accesos", ruta: "/admin/usuarios" },
  { modulo_key: "auditoria", nombre: "Auditoría", sistema: "LLAMADOR", categoria: "Reportes", ruta: "/admin/auditoria" },
  { modulo_key: "ocupacion_vivo", nombre: "Ocupación en vivo", sistema: "LLAMADOR", categoria: "Reportes", ruta: "/admin/ocupacion-vivo" },
  { modulo_key: "vista-medico", nombre: "Vista Médico", sistema: "LLAMADOR", categoria: "Operación", ruta: "/medico/setup" },
  { modulo_key: "vista-pantalla", nombre: "Vista Pantalla", sistema: "LLAMADOR", categoria: "Operación", ruta: "/pantalla/setup" },
  {
    modulo_key: "estadisticas",
    nombre: "Estadísticas y Tiempos",
    sistema: "DIGITURNO",
    categoria: "Tiempos y analítica",
    ruta: "/admin/digiturno/estadisticas",
  },
  {
    modulo_key: "trazabilidad",
    nombre: "Trazabilidad y Tiempos",
    sistema: "DIGITURNO",
    categoria: "Tiempos y analítica",
    ruta: "/admin/digiturno/trazabilidad",
  },
  {
    modulo_key: "trazabilidad-resumen",
    nombre: "Resumen y Tiempos",
    sistema: "DIGITURNO",
    categoria: "Tiempos y analítica",
    ruta: "/admin/digiturno/trazabilidad/resumen",
  },
  {
    modulo_key: "trazabilidad-pacientes",
    nombre: "Trazabilidad por paciente",
    sistema: "DIGITURNO",
    categoria: "Tiempos y analítica",
    ruta: "/admin/digiturno/trazabilidad/pacientes",
  },
  {
    modulo_key: "monitoreo",
    nombre: "Monitoreo",
    sistema: "DIGITURNO",
    categoria: "Tiempos y analítica",
    ruta: "/admin/digiturno/monitoreo",
  },
  {
    modulo_key: "produccion-facturacion",
    nombre: "Producción Facturación",
    sistema: "DIGITURNO",
    categoria: "Tiempos y analítica",
    ruta: "/admin/digiturno/produccion-facturacion",
  },
  {
    modulo_key: "produccion-autorizaciones",
    nombre: "Producción Autorizaciones",
    sistema: "DIGITURNO",
    categoria: "Tiempos y analítica",
    ruta: "/admin/digiturno/produccion-autorizaciones",
  },
  {
    modulo_key: "promedio-especialidad",
    nombre: "Promedio por Especialidad",
    sistema: "DIGITURNO",
    categoria: "Tiempos y analítica",
    ruta: "/admin/digiturno/promedio-especialidad",
  },
  { modulo_key: "digiturno-sedes", nombre: "Sedes", sistema: "DIGITURNO", categoria: "Gestión clínica", ruta: "/admin/digiturno/sedes" },
  { modulo_key: "digiturno-salas", nombre: "Salas", sistema: "DIGITURNO", categoria: "Gestión clínica", ruta: "/admin/digiturno/salas" },
  {
    modulo_key: "recepcion-admin",
    nombre: "Recepción",
    sistema: "DIGITURNO",
    categoria: "Configuración Digiturno",
    ruta: "/admin/digiturno/recepcion/asignacion",
  },
  {
    modulo_key: "recepcion-usuarios",
    nombre: "Gestión de usuarios recepción",
    sistema: "DIGITURNO",
    categoria: "Configuración Digiturno",
    ruta: "/admin/digiturno/recepcion/usuarios",
  },
  {
    modulo_key: "ventanillas",
    nombre: "Ventanillas",
    sistema: "DIGITURNO",
    categoria: "Configuración Digiturno",
    ruta: "/admin/digiturno/ventanillas",
  },
  {
    modulo_key: "ventanillas-gestion",
    nombre: "Gestión de ventanillas",
    sistema: "DIGITURNO",
    categoria: "Configuración Digiturno",
    ruta: "/admin/digiturno/ventanillas",
  },
  {
    modulo_key: "ventanillas-asignacion",
    nombre: "Asignación de atención",
    sistema: "DIGITURNO",
    categoria: "Configuración Digiturno",
    ruta: "/admin/digiturno/ventanillas/asignacion",
  },
  { modulo_key: "letras", nombre: "Letras por EPS", sistema: "DIGITURNO", categoria: "Configuración Digiturno", ruta: "/admin/digiturno/letras" },
  { modulo_key: "prioridades", nombre: "Prioridades", sistema: "DIGITURNO", categoria: "Configuración Digiturno", ruta: "/admin/digiturno/prioridades" },
  {
    modulo_key: "usuarios-digiturno",
    nombre: "Usuarios",
    sistema: "DIGITURNO",
    categoria: "Gestión de usuarios",
    ruta: "/admin/digiturno/usuarios",
  },
  {
    modulo_key: "digiturno-auditoria",
    nombre: "Auditoría",
    sistema: "DIGITURNO",
    categoria: "Auditoría y control",
    ruta: "/admin/digiturno/auditoria",
  },
  { modulo_key: "recepcion", nombre: "Vista Recepción", sistema: "DIGITURNO", categoria: "Operación", ruta: "/recepcion" },
  { modulo_key: "facturacion", nombre: "Vista Facturación", sistema: "DIGITURNO", categoria: "Operación", ruta: "/facturacion" },
  {
    modulo_key: "vista-pantalla-digiturno",
    nombre: "Vista Pantalla",
    sistema: "DIGITURNO",
    categoria: "Operación",
    ruta: "/pantalla/setup",
  },
];

const ROUTE_RULES: { prefix: string; keys: string[] }[] = [
  { prefix: "/admin/digiturno/trazabilidad/pacientes", keys: ["trazabilidad-pacientes", "trazabilidad"] },
  { prefix: "/admin/digiturno/trazabilidad/resumen", keys: ["trazabilidad-resumen", "trazabilidad"] },
  { prefix: "/admin/digiturno/trazabilidad", keys: ["trazabilidad", "trazabilidad-resumen", "trazabilidad-pacientes"] },
  { prefix: "/admin/digiturno/ventanillas/asignacion", keys: ["ventanillas-asignacion", "ventanillas"] },
  { prefix: "/admin/digiturno/ventanillas", keys: ["ventanillas-gestion", "ventanillas"] },
  { prefix: "/admin/digiturno/recepcion/usuarios", keys: ["recepcion-usuarios", "recepcion-admin"] },
  { prefix: "/admin/digiturno/recepcion", keys: ["recepcion-asignacion", "recepcion-admin"] },
  { prefix: "/admin/pantalla-video", keys: ["pantalla_video"] },
  { prefix: "/admin/ocupacion-vivo", keys: ["ocupacion_vivo"] },
  { prefix: "/admin/auditoria", keys: ["auditoria"] },
  { prefix: "/admin/usuarios", keys: ["usuarios"] },
  { prefix: "/admin/digiturno/usuarios", keys: ["usuarios-digiturno"] },
  { prefix: "/admin/digiturno/auditoria", keys: ["digiturno-auditoria"] },
  { prefix: "/admin/digiturno/sedes", keys: ["digiturno-sedes"] },
  { prefix: "/admin/digiturno/salas", keys: ["digiturno-salas"] },
  { prefix: "/admin/digiturno/monitoreo", keys: ["monitoreo"] },
  { prefix: "/admin/digiturno/produccion-facturacion", keys: ["produccion-facturacion"] },
  { prefix: "/admin/digiturno/produccion-autorizaciones", keys: ["produccion-autorizaciones"] },
  { prefix: "/admin/digiturno/promedio-especialidad", keys: ["promedio-especialidad"] },
  { prefix: "/admin/digiturno/estadisticas", keys: ["estadisticas"] },
  { prefix: "/admin/digiturno/prioridades", keys: ["prioridades"] },
  { prefix: "/admin/digiturno/letras", keys: ["letras"] },
  { prefix: "/admin/dashboard", keys: ["dashboard"] },
  { prefix: "/admin/sedes", keys: ["sedes"] },
  { prefix: "/admin/salas", keys: ["salas"] },
  { prefix: "/admin/consultorios", keys: ["consultorios"] },
  { prefix: "/admin/pantallas", keys: ["pantallas"] },
  { prefix: "/medico/setup", keys: ["vista-medico"] },
  { prefix: "/medico/call", keys: ["vista-medico"] },
  { prefix: "/pantalla/setup", keys: ["vista-pantalla", "vista-pantalla-digiturno"] },
  { prefix: "/pantalla/view", keys: ["vista-pantalla", "vista-pantalla-digiturno"] },
  { prefix: "/recepcion", keys: ["recepcion"] },
  { prefix: "/facturacion", keys: ["facturacion"] },
];

ROUTE_RULES.sort((a, b) => b.prefix.length - a.prefix.length);

const CATALOG_KEYS = new Set(ADMIN_MODULE_CATALOG.map((m) => m.modulo_key));

export function isAdminFullAccess(rol: string | null | undefined, modulos: string[] | null | undefined): boolean {
  return rol === "ADMIN" || (modulos?.includes("*") ?? false);
}

export function hasAdminModule(
  rol: string | null | undefined,
  modulos: string[] | null | undefined,
  moduloKey: string,
): boolean {
  if (isAdminFullAccess(rol, modulos)) return true;
  if (rol !== "GESTOR" || !modulos?.length) return false;
  const set = new Set(modulos);
  if (set.has(moduloKey)) return true;
  const parent = CHILD_PARENT[moduloKey];
  return parent !== undefined && set.has(parent);
}

export function hasAnyAdminModule(
  rol: string | null | undefined,
  modulos: string[] | null | undefined,
  keys: string[],
): boolean {
  return keys.some((k) => hasAdminModule(rol, modulos, k));
}

export function moduleKeysForPathname(pathname: string): string[] | null {
  const path = pathname.split("?")[0];
  if (!path.startsWith("/admin") && !path.startsWith("/medico") && !path.startsWith("/pantalla") && path !== "/recepcion" && !path.startsWith("/recepcion/") && path !== "/facturacion" && !path.startsWith("/facturacion/")) {
    if (path === "/admin" || path.startsWith("/admin/")) {
      /* continue */
    } else {
      return null;
    }
  }
  for (const rule of ROUTE_RULES) {
    if (path === rule.prefix || path.startsWith(`${rule.prefix}/`)) {
      return rule.keys;
    }
  }
  if (path.startsWith("/admin/digiturno")) {
    return ["estadisticas"];
  }
  if (path.startsWith("/admin")) {
    return ["dashboard"];
  }
  return null;
}

export function canAccessAdminPath(
  rol: string | null | undefined,
  modulos: string[] | null | undefined,
  pathname: string,
): boolean {
  if (rol === "ADMIN") return true;
  if (rol !== "GESTOR") return false;
  const keys = moduleKeysForPathname(pathname);
  if (keys === null) return true;
  return hasAnyAdminModule(rol, modulos, keys);
}

/** Orden estable según catálogo (primer módulo habilitado). */
export function primeraRutaPermitidaGestor(modulos: string[]): string | null {
  if (!modulos.length) return null;
  if (modulos.includes("*")) return "/admin/dashboard";
  for (const m of ADMIN_MODULE_CATALOG) {
    if (hasAdminModule("GESTOR", modulos, m.modulo_key)) {
      return m.ruta;
    }
  }
  return null;
}

export function modulosPorSistema(sistema: AdminSistema): AdminModuleDef[] {
  return ADMIN_MODULE_CATALOG.filter((m) => m.sistema === sistema);
}

export function countModulosGestor(modulos: string[] | undefined): number {
  if (!modulos?.length || modulos.includes("*")) return 0;
  return modulos.filter((k) => CATALOG_KEYS.has(k)).length;
}

export function gestorTieneModuloLlamador(rol: string | null, modulos: string[] | null | undefined): boolean {
  if (isAdminFullAccess(rol, modulos)) return true;
  return ADMIN_MODULE_CATALOG.some((m) => m.sistema === "LLAMADOR" && hasAdminModule(rol, modulos, m.modulo_key));
}

export function gestorTieneModuloDigiturno(rol: string | null, modulos: string[] | null | undefined): boolean {
  if (isAdminFullAccess(rol, modulos)) return true;
  return ADMIN_MODULE_CATALOG.some((m) => m.sistema === "DIGITURNO" && hasAdminModule(rol, modulos, m.modulo_key));
}