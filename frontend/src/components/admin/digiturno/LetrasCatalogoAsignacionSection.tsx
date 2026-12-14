import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { GripVertical, Search, X } from "lucide-react";

import { normalizeSearchText } from "../../../lib/searchText";
import type { DigiturnoLetraMini } from "../../../types";

const CATALOGO_VISIBLE_INICIAL = 8;

export function LetrasCatalogoAsignacionSection({
  letras,
  resetKey,
  onDragStart,
  onDragEnd,
}: {
  letras: DigiturnoLetraMini[];
  resetKey: string | number;
  onDragStart: (letra: DigiturnoLetraMini) => void;
  onDragEnd: () => void;
}) {
  const [busquedaLetra, setBusquedaLetra] = useState("");
  const [mostrarTodasLetrasCatalogo, setMostrarTodasLetrasCatalogo] = useState(false);

  useEffect(() => {
    setBusquedaLetra("");
    setMostrarTodasLetrasCatalogo(false);
  }, [resetKey]);

  const queryNorm = useMemo(() => normalizeSearchText(busquedaLetra.trim()), [busquedaLetra]);

  const letrasFiltradas = useMemo(() => {
    if (!queryNorm) return letras;
    return letras.filter(
      (l) =>
        normalizeSearchText(l.letra).includes(queryNorm) ||
        normalizeSearchText(l.nombre_eps).includes(queryNorm),
    );
  }, [letras, queryNorm]);

  const letrasVisibles = useMemo(() => {
    if (mostrarTodasLetrasCatalogo) return letrasFiltradas;
    return letrasFiltradas.slice(0, CATALOGO_VISIBLE_INICIAL);
  }, [letrasFiltradas, mostrarTodasLetrasCatalogo]);

  const hayMasEnCatalogo = letrasFiltradas.length > CATALOGO_VISIBLE_INICIAL;
  const busquedaActiva = busquedaLetra.trim().length > 0;

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Letras / servicios (catálogo global)
        </h3>
        <label className="relative block w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <input
            type="text"
            autoComplete="off"
            value={busquedaLetra}
            onChange={(e) => {
              setBusquedaLetra(e.target.value);
              setMostrarTodasLetrasCatalogo(false);
            }}
            placeholder="Buscar letra o servicio..."
            className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-9 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
          />
          {busquedaActiva && (
            <button
              type="button"
              onClick={() => {
                setBusquedaLetra("");
                setMostrarTodasLetrasCatalogo(false);
              }}
              className="search-clear-btn"
              aria-label="Limpiar búsqueda"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </label>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {letras.length === 0 ? (
          <p className="text-sm text-slate-500">No hay letras activas en el catálogo global.</p>
        ) : letrasFiltradas.length === 0 ? (
          <p className="text-sm text-slate-500">
            No se encontraron letras o servicios para &quot;{busquedaLetra.trim()}&quot;.
          </p>
        ) : (
          <>
            {letrasVisibles.map((letra) => (
              <motion.div
                key={letra.id}
                draggable
                layout
                onDragStart={() => onDragStart(letra)}
                onDragEnd={onDragEnd}
                className="flex cursor-grab items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm active:cursor-grabbing"
              >
                <GripVertical className="h-4 w-4 text-slate-400" aria-hidden />
                <span className="rounded-md bg-rose-50 px-2 py-0.5 text-sm font-black text-[#E11D48]">
                  {letra.letra}
                </span>
                <span className="max-w-[10rem] truncate text-sm text-slate-700">{letra.nombre_eps}</span>
              </motion.div>
            ))}
            {hayMasEnCatalogo && !mostrarTodasLetrasCatalogo && (
              <button
                type="button"
                title={`Mostrar todas las letras/servicios (${letrasFiltradas.length})`}
                onClick={() => setMostrarTodasLetrasCatalogo(true)}
                className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-bold text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              >
                ...
              </button>
            )}
            {hayMasEnCatalogo && mostrarTodasLetrasCatalogo && (
              <button
                type="button"
                onClick={() => setMostrarTodasLetrasCatalogo(false)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-500 transition-colors hover:text-rose-600"
              >
                Mostrar menos
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}