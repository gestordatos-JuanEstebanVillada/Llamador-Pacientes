import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Search, X } from "lucide-react";

import { normalizeSearchText } from "../../lib/searchText";

export type LocationSelectOption = {
  value: number;
  label: string;
  subtitle?: string;
  keywords?: string;
};

type LocationSelectProps = {
  label?: string;
  icon: ReactNode;
  placeholder: string;
  disabled?: boolean;
  value: number | "";
  options: LocationSelectOption[];
  onChange: (value: number | "") => void;
  searchThreshold?: number;
};

export function LocationSelect({
  label,
  icon,
  placeholder,
  disabled = false,
  value,
  options,
  onChange,
  searchThreshold = 5,
}: LocationSelectProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const selected = useMemo(
    () => (value === "" ? null : options.find((o) => o.value === value) ?? null),
    [options, value],
  );

  const showSearch = options.length > searchThreshold;
  const normalizedQuery = normalizeSearchText(search.trim());

  const filteredOptions = useMemo(() => {
    if (!showSearch || !normalizedQuery) return options;
    return options.filter((o) => {
      const hay = normalizeSearchText(
        [o.label, o.subtitle ?? "", o.keywords ?? ""].join(" "),
      );
      return hay.includes(normalizedQuery);
    });
  }, [options, normalizedQuery, showSearch]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setSearch("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [open]);

  useEffect(() => {
    if (open && showSearch) {
      const t = window.setTimeout(() => searchRef.current?.focus(), 0);
      return () => window.clearTimeout(t);
    }
    if (!open) setSearch("");
  }, [open, showSearch]);

  const toggleOpen = () => {
    if (disabled) return;
    setOpen((v) => !v);
  };

  const pick = (next: number) => {
    onChange(next);
    setOpen(false);
    setSearch("");
  };

  const triggerNormal = !open && !disabled;
  const triggerOpen = open && !disabled;

  return (
    <div ref={rootRef} className="relative w-full">
      {label && (
        <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      )}
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listId}
        onClick={toggleOpen}
        className={`w-full min-h-[48px] rounded-xl border bg-white px-3.5 py-2.5 text-left transition-all flex items-center justify-between gap-3 ${
          disabled
            ? "cursor-not-allowed border-slate-200/80 bg-slate-50/90 text-slate-400"
            : triggerOpen
              ? "border-[#E11D48] ring-4 ring-rose-500/10"
              : triggerNormal
                ? "border-slate-200 shadow-sm hover:border-slate-300"
                : "border-slate-200 shadow-sm"
        }`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
              disabled ? "bg-slate-100 text-slate-400" : "bg-rose-50 text-[#E11D48]"
            }`}
          >
            {icon}
          </span>
          <span className="min-w-0 flex-1">
            {selected ? (
              <>
                <span className="block truncate text-sm font-medium text-slate-800">
                  {selected.label}
                </span>
                {selected.subtitle && (
                  <span className="block truncate text-xs text-slate-500">{selected.subtitle}</span>
                )}
              </>
            ) : (
              <span className="block truncate text-sm font-normal text-slate-400">{placeholder}</span>
            )}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden
        />
      </button>

      <AnimatePresence>
        {open && !disabled && (
          <motion.div
            id={listId}
            role="listbox"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xl shadow-slate-900/10"
          >
            {showSearch && (
              <div className="border-b border-slate-100 bg-slate-50/60 p-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden
                  />
                  <input
                    ref={searchRef}
                    type="text"
                    autoComplete="off"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar..."
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-8 text-sm text-slate-800 outline-none focus:border-[#E11D48] focus:ring-2 focus:ring-rose-500/15"
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                  {search.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      className="search-clear-btn right-1.5"
                      aria-label="Limpiar búsqueda"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="max-h-56 space-y-1 overflow-y-auto p-1.5">
              {filteredOptions.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-slate-500">
                  No se encontraron resultados
                </p>
              ) : (
                filteredOptions.map((opt) => {
                  const isSelected = value === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => pick(opt.value)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                        isSelected
                          ? "bg-rose-50 font-semibold text-[#E11D48]"
                          : "font-medium text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate">{opt.label}</span>
                        {opt.subtitle && (
                          <span
                            className={`block truncate text-xs ${
                              isSelected ? "text-rose-600/80" : "text-slate-500"
                            }`}
                          >
                            {opt.subtitle}
                          </span>
                        )}
                      </span>
                      {isSelected && (
                        <Check className="h-4 w-4 shrink-0 text-[#E11D48]" aria-hidden />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}