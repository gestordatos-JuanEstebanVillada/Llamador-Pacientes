import { NavLink } from "react-router-dom";

const tabs = [
  {
    to: "/admin/digiturno/recepcion/asignacion",
    label: "Letras por piso / sala",
  },
  {
    to: "/admin/digiturno/recepcion/usuarios",
    label: "Gestión de usuarios recepción",
  },
] as const;

export function RecepcionAdminSubnav() {
  return (
    <nav
      className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3"
      aria-label="Secciones de Recepción"
    >
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          className={({ isActive }) =>
            `rounded-xl px-4 py-2 text-sm font-semibold transition ${
              isActive
                ? "bg-rose-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}