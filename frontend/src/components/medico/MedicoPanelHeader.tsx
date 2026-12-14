import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { BrandLogo } from "../BrandLogo";
import { MedicoWelcomeLine } from "./MedicoWelcomeLine";
import type { Rol } from "../../types";

interface MedicoPanelHeaderProps {
  title: string;
  medicoNombre?: string | null;
  username?: string | null;
  locationSuffix?: string | null;
  rol?: Rol | null;
  onLogout: () => void;
  headerEnd?: ReactNode;
}

export function MedicoPanelHeader({
  title,
  medicoNombre,
  username,
  locationSuffix,
  rol,
  onLogout,
  headerEnd,
}: MedicoPanelHeaderProps) {
  return (
    <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-4 shadow-sm">
      <div className="flex items-center gap-4">
        <BrandLogo className="h-10 w-auto" />
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-slate-800">{title}</h1>
          <MedicoWelcomeLine
            medicoNombre={medicoNombre}
            username={username}
            locationSuffix={locationSuffix}
          />
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3 text-sm">
        {headerEnd}
        {rol === "ADMIN" && (
          <Link to="/admin" className="text-rose-600 hover:text-rose-700 hover:underline">
            Admin
          </Link>
        )}
        <button type="button" onClick={onLogout} className="text-gray-500 hover:text-gray-800">
          Cerrar sesión
        </button>
      </div>
    </header>
  );
}