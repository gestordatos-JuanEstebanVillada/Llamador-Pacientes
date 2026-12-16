import { type ReactNode, useEffect } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";
import {
  canAccessAdminPath,
  gestorTieneModuloDigiturno,
  gestorTieneModuloLlamador,
  primeraRutaPermitidaGestor,
} from "../../lib/adminModules";

export function GestorSinModulos() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <p className="max-w-md text-lg font-semibold text-slate-800">
        Usuario Gestor sin módulos asignados
      </p>
      <p className="mt-2 max-w-md text-sm text-slate-500">
        Contacta al Administrador para habilitar tus vistas en el panel.
      </p>
    </div>
  );
}

export function AdminGestorGuard({ children }: { children: ReactNode }) {
  const { rol, modulosPermitidos } = useAuth();
  const location = useLocation();

  if (rol !== "GESTOR") {
    return <>{children}</>;
  }

  const mods = modulosPermitidos ?? [];
  const usable = mods.filter((m) => m && m !== "*");
  if (usable.length === 0) {
    return <GestorSinModulos />;
  }

  const first = primeraRutaPermitidaGestor(mods);
  const path = location.pathname;

  if (path === "/admin" || path === "/admin/") {
    return first ? <Navigate to={first} replace /> : <GestorSinModulos />;
  }

  if (!canAccessAdminPath(rol, mods, path)) {
    return first ? <Navigate to={first} replace /> : <GestorSinModulos />;
  }

  return <>{children}</>;
}

/** Ajusta pestaña Digiturno/Llamador si el GESTOR solo tiene un sistema. */
export function useGestorAdminModuleDefault(
  adminModule: "llamador" | "digiturno",
  setAdminModule: (m: "llamador" | "digiturno") => void,
) {
  const { rol, modulosPermitidos } = useAuth();
  useEffect(() => {
    if (rol !== "GESTOR") return;
    const ll = gestorTieneModuloLlamador(rol, modulosPermitidos);
    const dg = gestorTieneModuloDigiturno(rol, modulosPermitidos);
    if (dg && !ll && adminModule !== "digiturno") {
      setAdminModule("digiturno");
    } else if (ll && !dg && adminModule !== "llamador") {
      setAdminModule("llamador");
    }
  }, [rol, modulosPermitidos, adminModule, setAdminModule]);
}