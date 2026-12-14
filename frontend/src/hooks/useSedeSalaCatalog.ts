import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";

import { api } from "../lib/api";
import type { Sala, Sede } from "../types";

export function sedeIdsEqual(a: number | "" | string, b: number | "" | string): boolean {
  if (a === "" || b === "") return false;
  return String(a) === String(b);
}

export function filterSalasActivasForSede(salas: Sala[], sedeId: number | ""): Sala[] {
  if (sedeId === "") return [];
  return salas.filter((s) => s.activo !== false && sedeIdsEqual(s.sede_id, sedeId));
}

export function pickDefaultSedeId(
  sedes: Sede[],
  current: number | "",
  preselectDefaults = true,
): number | "" {
  if (current !== "" && sedes.some((s) => sedeIdsEqual(s.id, current))) return current;
  if (!preselectDefaults) return "";
  const activas = sedes.filter((s) => s.activo !== false);
  if (activas.length === 0) return "";
  return activas[0].id;
}

export function pickDefaultSalaId(
  salas: Sala[],
  current: number | "",
  preselectDefaults = true,
): number | "" {
  if (current !== "" && salas.some((s) => sedeIdsEqual(s.id, current))) return current;
  if (!preselectDefaults) return "";
  if (salas.length === 0) return "";
  return salas[0].id;
}

export interface SedeSalaCatalogOptions {
  /** Si es false, no preselecciona la primera sede/sala (configuración de puesto en blanco). */
  preselectDefaults?: boolean;
}

/**
 * Catálogo sede → salas para configuración de puesto (Facturación / Recepción).
 */
export function useSedeSalaCatalog(
  token: string | null,
  draftSedeId: number | "",
  setDraftSedeId: Dispatch<SetStateAction<number | "">>,
  setDraftSalaId: Dispatch<SetStateAction<number | "">>,
  onSedeWillChange?: () => void,
  options?: SedeSalaCatalogOptions,
) {
  const preselectDefaults = options?.preselectDefaults !== false;
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [salas, setSalas] = useState<Sala[]>([]);
  const [loadingSalas, setLoadingSalas] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void (async () => {
      try {
        const rows = await api.getSedes(token);
        if (cancelled) return;
        const list = (rows as Sede[]).filter((s) => s.activo !== false);
        setSedes(list);
        setDraftSedeId((prev) => pickDefaultSedeId(list, prev, preselectDefaults));
      } catch {
        if (!cancelled) setSedes([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, setDraftSedeId, preselectDefaults]);

  useEffect(() => {
    if (!token || draftSedeId === "") {
      setSalas([]);
      return;
    }
    let cancelled = false;
    setLoadingSalas(true);
    void (async () => {
      try {
        const rows = await api.getSalas(token, Number(draftSedeId));
        if (cancelled) return;
        const activas = filterSalasActivasForSede(rows as Sala[], draftSedeId);
        setSalas(activas);
        setDraftSalaId((prev) => pickDefaultSalaId(activas, prev, preselectDefaults));
      } catch {
        if (!cancelled) {
          setSalas([]);
          setDraftSalaId("");
        }
      } finally {
        if (!cancelled) setLoadingSalas(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, draftSedeId, setDraftSalaId, preselectDefaults]);

  const onSedeChange = useCallback(
    (sedeId: number) => {
      onSedeWillChange?.();
      setDraftSedeId(sedeId);
      setDraftSalaId("");
      setSalas([]);
    },
    [setDraftSedeId, setDraftSalaId, onSedeWillChange],
  );

  return { sedes, salas, loadingSalas, onSedeChange };
}