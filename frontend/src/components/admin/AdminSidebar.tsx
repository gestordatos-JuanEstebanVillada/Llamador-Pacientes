import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Activity,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Film,
  Hash,
  Layers,
  LayoutDashboard,
  BookOpen,
  LogOut,
  Monitor,
  Stethoscope,
  Ticket,
  Users,
  Warehouse,
  Route,
  ConciergeBell,
  Tv,
  UserCheck,
  ShieldCheck,
} from "lucide-react";

import { BrandLogo } from "../BrandLogo";
import type { AdminPanelModule } from "../../constants/storage";
import {
  gestorTieneModuloDigiturno,
  gestorTieneModuloLlamador,
  hasAdminModule,
} from "../../lib/adminModules";

export type AdminTab =
  | "dashboard"
  | "sedes"
  | "salas"
  | "consultorios"
  | "pantallas"
  | "pantalla_video"
  | "usuarios"
  | "auditoria"
  | "ocupacion_vivo";

export type DigiturnoAdminTab =
  | "estadisticas"
  | "prioridades"
  | "letras"
  | "ventanillas";

type NavSubItem = {
  id: string;
  label: string;
  to: string;
};

type NavItem = {
  id: string;
  label: string;
  icon: ReactNode;
  to: string;
  children?: NavSubItem[];
  adminOnly?: boolean;
};

type NavCategory = {
  title: string;
  items: NavItem[];
};

const VENTANILLAS_BASE = "/admin/digiturno/ventanillas";
const RECEPCION_ADMIN_BASE = "/admin/digiturno/recepcion/asignacion";
const TRAZABILIDAD_BASE = "/admin/digiturno/trazabilidad";

const LLAMADOR_NAV: NavCategory[] = [
  {
    title: "Módulos",
    items: [{ id: "dashboard", label: "Dashboard", to: "/admin/dashboard", icon: <LayoutDashboard className="h-5 w-5 shrink-0" /> }],
  },
  {
    title: "Gestión clínica",
    items: [
      { id: "sedes", label: "Sedes", to: "/admin/sedes", icon: <Building2 className="h-5 w-5 shrink-0" /> },
      { id: "salas", label: "Salas", to: "/admin/salas", icon: <Layers className="h-5 w-5 shrink-0" /> },
      { id: "consultorios", label: "Consultorios", to: "/admin/consultorios", icon: <Stethoscope className="h-5 w-5 shrink-0" /> },
    ],
  },
  {
    title: "Dispositivos",
    items: [
      { id: "pantallas", label: "Pantallas", to: "/admin/pantallas", icon: <Monitor className="h-5 w-5 shrink-0" /> },
      {
        id: "pantalla_video",
        label: "Video de Pantalla",
        to: "/admin/pantalla-video",
        icon: <Film className="h-5 w-5 shrink-0" />,
        adminOnly: true,
      },
    ],
  },
  {
    title: "Control de accesos",
    items: [{ id: "usuarios", label: "Usuarios", to: "/admin/usuarios", icon: <Users className="h-5 w-5 shrink-0" /> }],
  },
  {
    title: "Reportes",
    items: [
      { id: "auditoria", label: "Auditoría", to: "/admin/auditoria", icon: <ClipboardList className="h-5 w-5 shrink-0" /> },
      {
        id: "ocupacion_vivo",
        label: "Ocupación en vivo",
        to: "/admin/ocupacion-vivo",
        icon: <Activity className="h-5 w-5 shrink-0" />,
      },
    ],
  },
  {
    title: "Operación",
    items: [
      {
        id: "vista-medico",
        label: "Vista Médico",
        to: "/medico/setup",
        icon: <Stethoscope className="h-5 w-5 shrink-0" />,
      },
      {
        id: "vista-pantalla",
        label: "Vista Pantalla",
        to: "/pantalla/setup",
        icon: <Tv className="h-5 w-5 shrink-0" />,
      },
    ],
  },
];

const DIGITURNO_NAV: NavCategory[] = [
  {
    title: "Tiempos y analítica",
    items: [
      {
        id: "estadisticas",
        label: "Estadísticas y Tiempos",
        to: "/admin/digiturno/estadisticas",
        icon: <Clock className="h-5 w-5 shrink-0" />,
      },
      {
        id: "trazabilidad",
        label: "Trazabilidad y Tiempos",
        to: TRAZABILIDAD_BASE,
        icon: <Route className="h-5 w-5 shrink-0" />,
        adminOnly: true,
        children: [
          {
            id: "trazabilidad-resumen",
            label: "Resumen y Tiempos",
            to: `${TRAZABILIDAD_BASE}/resumen`,
          },
          {
            id: "trazabilidad-pacientes",
            label: "Trazabilidad por paciente",
            to: `${TRAZABILIDAD_BASE}/pacientes`,
          },
        ],
      },
      {
        id: "monitoreo",
        label: "Monitoreo",
        to: "/admin/digiturno/monitoreo",
        icon: <Monitor className="h-5 w-5 shrink-0" />,
        adminOnly: true,
      },
      {
        id: "produccion-facturacion",
        label: "Producción Facturación",
        to: "/admin/digiturno/produccion-facturacion",
        icon: <UserCheck className="h-5 w-5 shrink-0" />,
        adminOnly: true,
      },
      {
        id: "produccion-autorizaciones",
        label: "Producción Autorizaciones",
        to: "/admin/digiturno/produccion-autorizaciones",
        icon: <ShieldCheck className="h-5 w-5 shrink-0" />,
        adminOnly: true,
      },
      {
        id: "promedio-especialidad",
        label: "Promedio por Especialidad",
        to: "/admin/digiturno/promedio-especialidad",
        icon: <Activity className="h-5 w-5 shrink-0" />,
        adminOnly: true,
      },
    ],
  },
  {
    title: "Gestión clínica",
    items: [
      {
        id: "digiturno-sedes",
        label: "Sedes",
        to: "/admin/digiturno/sedes",
        icon: <Building2 className="h-5 w-5 shrink-0" />,
        adminOnly: true,
      },
      {
        id: "digiturno-salas",
        label: "Salas",
        to: "/admin/digiturno/salas",
        icon: <Layers className="h-5 w-5 shrink-0" />,
        adminOnly: true,
      },
    ],
  },
  {
    title: "Configuración Digiturno",
    items: [
      {
        id: "recepcion-admin",
        label: "Recepción",
        to: RECEPCION_ADMIN_BASE,
        icon: <ConciergeBell className="h-5 w-5 shrink-0" />,
        children: [
          {
            id: "recepcion-asignacion",
            label: "Letras por piso / sala",
            to: "/admin/digiturno/recepcion/asignacion",
          },
          {
            id: "recepcion-usuarios",
            label: "Gestión de usuarios recepción",
            to: "/admin/digiturno/recepcion/usuarios",
          },
        ],
      },
      {
        id: "ventanillas",
        label: "Ventanillas",
        to: "/admin/digiturno/ventanillas",
        icon: <Warehouse className="h-5 w-5 shrink-0" />,
        children: [
          {
            id: "ventanillas-gestion",
            label: "Gestión de ventanillas",
            to: "/admin/digiturno/ventanillas",
          },
          {
            id: "ventanillas-asignacion",
            label: "Asignación de atención",
            to: "/admin/digiturno/ventanillas/asignacion",
          },
        ],
      },
      {
        id: "letras",
        label: "Letras por EPS",
        to: "/admin/digiturno/letras",
        icon: <Hash className="h-5 w-5 shrink-0" />,
      },
      {
        id: "prioridades",
        label: "Prioridades",
        to: "/admin/digiturno/prioridades",
        icon: <Ticket className="h-5 w-5 shrink-0" />,
      },
    ],
  },
  {
    title: "Gestión de usuarios",
    items: [
      {
        id: "usuarios-digiturno",
        label: "Usuarios",
        to: "/admin/digiturno/usuarios",
        icon: <Users className="h-5 w-5 shrink-0" />,
      },
    ],
  },
  {
    title: "Auditoría y control",
    items: [
      {
        id: "digiturno-auditoria",
        label: "Auditoría",
        to: "/admin/digiturno/auditoria",
        icon: <ClipboardList className="h-5 w-5 shrink-0" />,
      },
    ],
  },
  {
    title: "Operación",
    items: [
      {
        id: "recepcion",
        label: "Vista Recepción",
        to: "/recepcion",
        icon: <Users className="h-5 w-5 shrink-0" />,
      },
      {
        id: "facturacion",
        label: "Vista Facturación",
        to: "/facturacion",
        icon: <ClipboardList className="h-5 w-5 shrink-0" />,
      },
      {
        id: "vista-pantalla-digiturno",
        label: "Vista Pantalla",
        to: "/pantalla/setup",
        icon: <Tv className="h-5 w-5 shrink-0" />,
      },
    ],
  },
];

interface AdminSidebarProps {
  adminModule: AdminPanelModule;
  onModuleChange: (module: AdminPanelModule) => void;
  onLogout: () => void;
  /** Punto verde en «Ocupación en vivo» cuando hay médicos conectados. */
  medicosEnVivo?: number;
  isAdmin?: boolean;
  rol?: string | null;
  modulosPermitidos?: string[];
}

function itemVisibleForUser(
  item: NavItem,
  isAdmin: boolean,
  rol: string | null | undefined,
  modulos: string[] | undefined,
): boolean {
  if (isAdmin) return true;
  if (rol !== "GESTOR") return !item.adminOnly;
  if (item.children?.length) {
    const parentOk = hasAdminModule(rol, modulos, item.id);
    const childOk = item.children.some((sub) => hasAdminModule(rol, modulos, sub.id));
    return parentOk || childOk;
  }
  return hasAdminModule(rol, modulos, item.id);
}

function visibleChildren(
  item: NavItem,
  isAdmin: boolean,
  rol: string | null | undefined,
  modulos: string[] | undefined,
): NavSubItem[] {
  if (!item.children?.length) return [];
  if (isAdmin) return item.children;
  return item.children.filter((sub) => hasAdminModule(rol, modulos, sub.id));
}

function isVentanillasGestiónActive(pathname: string): boolean {
  return pathname === VENTANILLAS_BASE || pathname === `${VENTANILLAS_BASE}/`;
}

function isRecepcionGestionActive(pathname: string): boolean {
  return (
    pathname === RECEPCION_ADMIN_BASE ||
    pathname.startsWith(`${RECEPCION_ADMIN_BASE}/`) ||
    pathname === "/admin/digiturno/recepcion" ||
    pathname.startsWith("/admin/digiturno/recepcion/")
  );
}

function isNavItemActive(pathname: string, to: string): boolean {
  return pathname === to || pathname.startsWith(`${to}/`);
}

export function AdminSidebar({
  adminModule,
  onModuleChange,
  onLogout,
  medicosEnVivo = 0,
  isAdmin = false,
  rol = null,
  modulosPermitidos = [],
}: AdminSidebarProps) {
  const showLlamadorTab = isAdmin || gestorTieneModuloLlamador(rol, modulosPermitidos);
  const showDigiturnoTab = isAdmin || gestorTieneModuloDigiturno(rol, modulosPermitidos);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const location = useLocation();
  const nav = adminModule === "digiturno" ? DIGITURNO_NAV : LLAMADOR_NAV;
  const isDigiturnoNav = adminModule === "digiturno";
  const navItemLabelClass = isDigiturnoNav
    ? "text-[13.5px] leading-tight whitespace-normal"
    : "truncate whitespace-nowrap";
  const [ventanillasOpen, setVentanillasOpen] = useState(() =>
    location.pathname.startsWith(VENTANILLAS_BASE),
  );
  const [recepcionAdminOpen, setRecepcionAdminOpen] = useState(() =>
    location.pathname.includes("/admin/digiturno/recepcion"),
  );
  const [trazabilidadOpen, setTrazabilidadOpen] = useState(() =>
    location.pathname.startsWith(TRAZABILIDAD_BASE),
  );

  useEffect(() => {
    if (location.pathname.startsWith(VENTANILLAS_BASE)) {
      setVentanillasOpen(true);
    }
    if (location.pathname.includes("/digiturno/recepcion")) {
      setRecepcionAdminOpen(true);
    }
    if (location.pathname.startsWith(TRAZABILIDAD_BASE)) {
      setTrazabilidadOpen(true);
    }
  }, [location.pathname]);

  return (
    <aside
      className={`${
        isCollapsed ? "w-20" : "w-64"
      } h-full shrink-0 bg-white border-r border-gray-200 flex flex-col shadow-sm transition-all duration-300 ease-in-out overflow-hidden`}
    >
      <div
        className={`shrink-0 flex items-center gap-2 border-b border-gray-100 p-3 ${
          isCollapsed ? "flex-col justify-center" : "justify-between"
        }`}
      >
        <BrandLogo
          className={`${isCollapsed ? "h-8 w-8 object-contain" : "h-10 w-auto"} transition-all duration-300`}
        />
        <button
          type="button"
          onClick={() => setIsCollapsed((c) => !c)}
          aria-label={isCollapsed ? "Expandir menú" : "Colapsar menú"}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-slate-600 hover:bg-slate-50 hover:text-rose-600 transition-colors"
        >
          {isCollapsed ? (
            <ChevronRight className="h-4 w-4" aria-hidden />
          ) : (
            <ChevronLeft className="h-4 w-4" aria-hidden />
          )}
        </button>
      </div>

      {!isCollapsed && (showLlamadorTab || showDigiturnoTab) && (
        <div className="shrink-0 border-b border-gray-100 px-3 py-3">
          <div
            className="flex rounded-xl border border-gray-200 bg-slate-50 p-1 text-xs font-medium"
            role="tablist"
            aria-label="Módulo administrativo"
          >
            {showLlamadorTab && (
              <button
                type="button"
                role="tab"
                aria-selected={adminModule === "llamador"}
                onClick={() => onModuleChange("llamador")}
                className={`flex-1 rounded-lg px-2 py-2 transition-colors ${
                  adminModule === "llamador"
                    ? "bg-white text-rose-600 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Llamador
              </button>
            )}
            {showDigiturnoTab && (
              <button
                type="button"
                role="tab"
                aria-selected={adminModule === "digiturno"}
                onClick={() => onModuleChange("digiturno")}
                className={`flex-1 rounded-lg px-2 py-2 transition-colors ${
                  adminModule === "digiturno"
                    ? "bg-white text-rose-600 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Digiturno
              </button>
            )}
          </div>
        </div>
      )}

      <nav
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-2 ${
          adminModule === "digiturno" ? "space-y-0" : "space-y-4"
        }`}
      >
        {nav.map((category, categoryIndex) => {
          const visibleItems = category.items.filter((item) =>
            itemVisibleForUser(item, isAdmin, rol, modulosPermitidos),
          );
          if (visibleItems.length === 0) return null;
          return (
          <div
            key={category.title}
            className={adminModule === "digiturno" ? `${categoryIndex === 0 ? "mt-2" : "mt-5"}` : undefined}
          >
            <p
              className={`px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 transition-opacity duration-200 ${
                isCollapsed ? "opacity-0 h-0 mb-0 overflow-hidden" : "opacity-100"
              }`}
            >
              {category.title}
            </p>
            <ul className="space-y-0.5">
              {visibleItems.map((item) => {
                const subItems = visibleChildren(item, isAdmin, rol, modulosPermitidos);
                const hasChildren = subItems.length > 0 && !isCollapsed;
                const ventanillasSection = item.id === "ventanillas" && hasChildren;
                const recepcionAdminSection = item.id === "recepcion-admin" && hasChildren;
                const trazabilidadSection = item.id === "trazabilidad" && hasChildren;
                const expandableSection =
                  ventanillasSection || recepcionAdminSection || trazabilidadSection;
                const sectionBase = ventanillasSection
                  ? VENTANILLAS_BASE
                  : recepcionAdminSection
                    ? RECEPCION_ADMIN_BASE
                    : trazabilidadSection
                      ? TRAZABILIDAD_BASE
                      : "";
                const sectionOpen = ventanillasSection
                  ? ventanillasOpen
                  : recepcionAdminSection
                    ? recepcionAdminOpen
                    : trazabilidadOpen;
                const setSectionOpen = ventanillasSection
                  ? setVentanillasOpen
                  : recepcionAdminSection
                    ? setRecepcionAdminOpen
                    : setTrazabilidadOpen;
                const childActive = expandableSection && location.pathname.startsWith(sectionBase);
                const active =
                  !expandableSection && isNavItemActive(location.pathname, item.to);
                const showLiveDot = item.id === "ocupacion_vivo" && medicosEnVivo > 0;

                if (expandableSection) {
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setSectionOpen((o) => !o)}
                        title={isCollapsed ? item.label : undefined}
                        className={`w-full flex items-center gap-2.5 rounded-xl py-2.5 text-sm transition-colors ${
                          isCollapsed ? "justify-center px-2" : "gap-3 px-3 pr-2"
                        } ${
                          childActive
                            ? "bg-rose-50 text-[#E11D48] font-medium"
                            : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        }`}
                      >
                        <span className={childActive ? "text-[#E11D48]" : "text-slate-500"}>{item.icon}</span>
                        <span
                          className={`min-w-0 flex-1 text-left ${
                            isCollapsed ? "hidden" : navItemLabelClass
                          }`}
                        >
                          {item.label}
                        </span>
                        {!isCollapsed && (
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                              sectionOpen ? "rotate-180" : ""
                            }`}
                            aria-hidden
                          />
                        )}
                      </button>
                      {sectionOpen && (
                        <ul className="relative mt-0.5 space-y-0.5 border-l border-slate-200 ml-5 pl-2">
                          {subItems.map((sub) => {
                            const subActive =
                              sub.to === VENTANILLAS_BASE
                                ? isVentanillasGestiónActive(location.pathname)
                                : sub.to === RECEPCION_ADMIN_BASE
                                  ? isRecepcionGestionActive(location.pathname)
                                  : location.pathname === sub.to ||
                                    location.pathname.startsWith(`${sub.to}/`);
                            return (
                              <li key={sub.id}>
                                <Link
                                  to={sub.to}
                                  className={`block rounded-xl py-2 pl-8 pr-3 text-sm transition-colors ${
                                    subActive
                                      ? "bg-rose-50 font-medium text-[#E11D48]"
                                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                                  }`}
                                >
                                  {sub.label}
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                }

                return (
                  <li key={item.id}>
                    <Link
                      to={item.to}
                      title={isCollapsed ? item.label : undefined}
                      className={`w-full flex items-center gap-3 text-sm transition-colors ${
                        isCollapsed ? "justify-center px-2 py-2.5" : "px-3 py-2.5"
                      } ${
                        active
                          ? "bg-rose-50 text-rose-600 rounded-xl font-medium"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-xl"
                      }`}
                    >
                      <span className={`relative ${active ? "text-rose-600" : "text-slate-500"}`}>
                        {item.icon}
                        {showLiveDot && isCollapsed && (
                          <span
                            className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white"
                            aria-hidden
                          />
                        )}
                      </span>
                      <span
                        className={`transition-all duration-200 ${
                          isCollapsed ? "w-0 opacity-0 hidden" : `opacity-100 min-w-0 flex-1 ${navItemLabelClass}`
                        }`}
                      >
                        {item.label}
                      </span>
                      {showLiveDot && !isCollapsed && (
                        <span
                          className="ml-auto h-2 w-2 shrink-0 rounded-full bg-emerald-500 animate-pulse"
                          title="Hay médicos conectados"
                          aria-hidden
                        />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
        })}
      </nav>

      <div className="mt-auto shrink-0 border-t border-gray-200 p-2 space-y-1">
        <Link
          to="/admin/manual"
          title={isCollapsed ? "Mapa de flujo" : undefined}
          aria-label="Mapa de flujo"
          className={`w-full flex items-center gap-3 rounded-xl text-sm transition-colors ${
            isCollapsed ? "justify-center px-2 py-2.5" : "px-3 py-2.5"
          } ${
            location.pathname === "/admin/manual" || location.pathname.startsWith("/admin/manual/")
              ? "bg-rose-50 text-rose-600 font-medium"
              : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          }`}
        >
          <BookOpen className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
          <span className={isCollapsed ? "hidden" : ""}>Mapa de flujo</span>
        </Link>
        <button
          type="button"
          onClick={onLogout}
          title={isCollapsed ? "Cerrar sesión" : undefined}
          className={`w-full flex items-center gap-3 rounded-xl text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors ${
            isCollapsed ? "justify-center px-2 py-2.5" : "px-3 py-2.5"
          }`}
        >
          <LogOut className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
          <span className={isCollapsed ? "hidden" : ""}>Cerrar sesión</span>
        </button>
      </div>
    </aside>
  );
}