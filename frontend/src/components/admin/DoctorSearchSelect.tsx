import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, Stethoscope, X } from "lucide-react";

import { normalizeSearchText } from "../../lib/searchText";
import type { Medico } from "../../types";

function medicoIniciales(nombre: string): string {
  const parts = nombre.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function DoctorSearchSelect({
  medicos,
  value,
  onChange,
  label = "Médico",
}: {
  medicos: Medico[];
  value: number | "";
  onChange: (id: number | "") => void;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const activos = useMemo(() => medicos.filter((m) => m.activo), [medicos]);
  const selected = useMemo(
    () => (value === "" ? null : activos.find((m) => m.id === value) ?? null),
    [activos, value],
  );

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query.trim());
    if (!q) return activos;
    return activos.filter((m) => normalizeSearchText(m.nombre).includes(q));
  }, [activos, query]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onMouse = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onMouse);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onMouse);
    };
  }, [open]);

  const pick = (id: number) => {
    onChange(id);
    setOpen(false);
    setQuery("");
  };

  const clear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("");
    setQuery("");
  };

  return (
    <div ref={rootRef} className="relative">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="mt-1 flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-left text-sm hover:border-slate-300 focus:outline-none focus-visible:border-[#E11D48] focus-visible:ring-2 focus-visible:ring-rose-100"
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <Stethoscope className="h-4 w-4 shrink-0 text-[#E11D48]" aria-hidden />
          <span className={selected ? "truncate font-medium text-slate-800" : "truncate text-slate-400"}>
            {selected ? selected.nombre : "Seleccionar médico..."}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {selected && (
            <span
              role="button"
              tabIndex={0}
              onClick={clear}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onChange("");
                }
              }}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Quitar médico"
            >
              <X className="h-4 w-4" aria-hidden />
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden
          />
        </span>
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1.5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 p-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Escribe el nombre del médico..."
                className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-9 text-sm focus:border-[#E11D48] focus:outline-none focus:ring-2 focus:ring-rose-100"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
          </div>
          <ul
            role="listbox"
            className="max-h-60 divide-y divide-slate-100 overflow-y-auto"
          >
            {filtered.length === 0 ? (
              <li className="px-4 py-6 text-center text-sm text-slate-500">Sin resultados</li>
            ) : (
              filtered.map((m) => {
                const active = value === m.id;
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => pick(m.id)}
                      className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-sm hover:bg-rose-50/50 ${
                        active ? "bg-rose-50/80" : ""
                      }`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-50 text-xs font-bold text-[#E11D48]">
                        {medicoIniciales(m.nombre)}
                      </span>
                      <span className="min-w-0 flex-1 font-medium text-slate-800">{m.nombre}</span>
                      {active && <Check className="h-4 w-4 shrink-0 text-[#E11D48]" aria-hidden />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}