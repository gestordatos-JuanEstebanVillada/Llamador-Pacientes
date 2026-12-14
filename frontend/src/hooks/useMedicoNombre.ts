import { useEffect, useState } from "react";

import { loadAuthRaw, saveAuthRaw } from "../constants/storage";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";

/** Nombre del médico desde sesión o `/api/auth/me` (sesiones antiguas sin medico_nombre). */
export function useMedicoNombre(): string | null {
  const { token, medicoNombre, rol } = useAuth();
  const [nombre, setNombre] = useState<string | null>(medicoNombre);

  useEffect(() => {
    setNombre(medicoNombre);
  }, [medicoNombre]);

  useEffect(() => {
    if (!token || nombre || (rol !== "MEDICO" && rol !== "ADMIN")) return;
    let cancelled = false;
    void (async () => {
      try {
        const profile = await api.me(token);
        const next = profile.medico_nombre?.trim() || null;
        if (cancelled || !next) return;
        setNombre(next);
        try {
          const raw = loadAuthRaw();
          if (raw) {
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            if (parsed.medicoNombre == null) {
              parsed.medicoNombre = next;
              saveAuthRaw(JSON.stringify(parsed));
            }
          }
        } catch {
          /* ignore */
        }
      } catch {
        /* opcional */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, nombre, rol]);

  return nombre;
}