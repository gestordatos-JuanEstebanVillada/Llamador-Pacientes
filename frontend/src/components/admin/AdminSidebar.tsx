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
  Hash,
  Layers,
  LayoutDashboard,
  LogOut,
  Monitor,
  Stethoscope,
  Ticket,
  Users,
  UserRound,
  Warehouse,
} from "lucide-react";

import { BrandLogo } from "../BrandLogo";
import type { AdminPanelModule } from "../../constants/storage";

export type AdminTab =
  | "dashboard"
  | "sedes"
  | "salas"
  | "consultorios"
  | "pantallas"
  | "medicos"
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
};

type NavCategory = {
  title: string;
  items: NavItem[];
};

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
    items: [{ id: "pantallas", label: "Pantallas", to: "/admin/pantallas", icon: <Monitor className="h-5 w-5 shrink-0" /> }],
  },
  {
    title: "Control de accesos",
    items: [
      { id: "medicos", label: "Médicos", to: "/admin/medicos", icon: <UserRound className="h-5 w-5 shrink-0" /> },
      { id: "usuarios", label: "Usuarios", to: "/admin/usuarios", icon: <Users className="h-5 w-5 shrink-0" /> },
    ],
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
];

const DIGITURNO_NAV: NavCategory[] = [
  {
    title: "Digiturno",
    items: [
      {
        id: "estadisticas",
        label: "Estadísticas y Tiempos",
        to: "/admin/digiturno/estadisticas",
        icon: <Clock className="h-5 w-5 shrink-0" />,
      },
      {
        id: "prioridades",
        label: "Prioridades",
        to: "/admin/digiturno/prioridades",
        icon: <Ticket className="h-5 w-5 shrink-0" />,
      },
      {
        id: "letras",
        label: "Letras por EPS",
        to: "/admin/digiturno/letras",
        icon: <Hash className="h-5 w-5 shrink-0" />,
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
        id: "usuarios-digiturno",
        label: "Usuarios",
        to: "/admin/digiturno/usuarios",
        icon: <Users className="h-5 w-5 shrink-0" />,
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
    ],
  },
];

interface AdminSidebarProps {
  adminModule: AdminPanelModule;
  onModuleChange: (module: AdminPanelModule) => void;
  onLogout: () => void;
  /** Punto verde en «Ocupación en vivo» cuando hay médicos conectados. */
  medicosEnVivo?: number;
}

const VENTANILLAS_BASE = "/admin/digiturno/ventanillas";

function isVentanillasGestiónActive(pathname: string): boolean {
  return pathname === VENTANILLAS_BASE || pathname === `${VENTANILLAS_BASE}/`;
}

function isNavItemActive(pathname: string, to: string): boolean {
  return pathname === to || pathname.startsWith(`${to}/`);
}

export function AdminSidebar({
  adminModule,
  onModuleChange,
  onLogout,
  medicosEnVivo = 0,
}: AdminSidebarProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const location = useLocation();
  const nav = adminModule === "digiturno" ? DIGITURNO_NAV : LLAMADOR_NAV;
  const [ventanillasOpen, setVentanillasOpen] = useState(() =>
    location.pathname.startsWith(VENTANILLAS_BASE),
  );

  useEffect(() => {
    if (location.pathname.startsWith(VENTANILLAS_BASE)) {
      setVentanillasOpen(true);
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

      {!isCollapsed && (
        <div className="shrink-0 border-b border-gray-100 px-3 py-3">
          <div
            className="flex rounded-xl border border-gray-200 bg-slate-50 p-1 text-xs font-medium"
            role="tablist"
            aria-label="Módulo administrativo"
          >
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
          </div>
        </div>
      )}

      <nav className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-2 space-y-4">
        {nav.map((category) => (
          <div key={category.title}>
            <p
              className={`px-3 mb-1.5 text-xs font-semibold text-slate-400 uppercase tracking-wider transition-opacity duration-200 ${
                isCollapsed ? "opacity-0 h-0 mb-0 overflow-hidden" : "opacity-100"
              }`}
            >
              {category.title}
            </p>
            <ul className="space-y-0.5">
              {category.items.map((item) => {
                const hasChildren = Boolean(item.children?.length) && !isCollapsed;
                const ventanillasSection = item.id === "ventanillas" && hasChildren;
                const childActive =
                  ventanillasSection && location.pathname.startsWith(VENTANILLAS_BASE);
                const active =
                  !ventanillasSection && isNavItemActive(location.pathname, item.to);
                const showLiveDot = item.id === "ocupacion_vivo" && medicosEnVivo > 0;

                if (ventanillasSection) {
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setVentanillasOpen((o) => !o)}
                        className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                          childActive
                            ? "bg-rose-50 text-[#E11D48] font-medium"
                            : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        }`}
                      >
                        <span className={childActive ? "text-[#E11D48]" : "text-slate-500"}>{item.icon}</span>
                        <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                            ventanillasOpen ? "rotate-180" : ""
                          }`}
                          aria-hidden
                        />
                      </button>
                      {ventanillasOpen && (
                        <ul className="relative mt-0.5 space-y-0.5 border-l border-slate-200 ml-5 pl-2">
                          {item.children!.map((sub) => {
                            const subActive =
                              sub.to === VENTANILLAS_BASE
                                ? isVentanillasGestiónActive(location.pathname)
                                : location.pathname.startsWith(sub.to);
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
                        className={`truncate whitespace-nowrap transition-all duration-200 ${
                          isCollapsed ? "w-0 opacity-0 hidden" : "opacity-100"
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
        ))}
      </nav>

      <div className="mt-auto shrink-0 border-t border-gray-200 p-2 space-y-1">
        {!isCollapsed && (
          <Link
            to="/medico/setup"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 hover:text-rose-700 transition-colors"
          >
            Vista médico
          </Link>
        )}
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