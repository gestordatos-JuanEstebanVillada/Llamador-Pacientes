import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";

import { normalizeSearchText } from "../../lib/searchText";

export interface SelectOption {
  value: string | number;
  label: string;
  sublabel?: string;
  disabled?: boolean;
}

type CustomSelectProps = {
  options: SelectOption[];
  value: string | number | "";
  onChange: (value: string | number) => void;
  placeholder?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  searchable?: boolean;
  searchThreshold?: number;
  className?: string;
  id?: string;
  "aria-label"?: string;
};

function sameValue(a: string | number | "", b: string | number): boolean {
  return String(a) === String(b);
}

export function CustomSelect({
  options,
  value,
  onChange,
  placeholder = "Seleccionar…",
  disabled = false,
  size = "md",
  searchable,
  searchThreshold = 8,
  className = "",
  id: idProp,
  "aria-label": ariaLabel,
}: CustomSelectProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [menuStyle, setMenuStyle] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    placement: "bottom" | "top";
  } | null>(null);

  const selected = useMemo(
    () => options.find((o) => sameValue(value, o.value)) ?? null,
    [options, value],
  );

  const showSearch = searchable ?? options.length > searchThreshold;
  const query = normalizeSearchText(search.trim());

  const filtered = useMemo(() => {
    if (!showSearch || !query) return options;
    return options.filter((o) => {
      const hay = normalizeSearchText([o.label, o.sublabel ?? ""].join(" "));
      return hay.includes(query);
    });
  }, [options, query, showSearch]);

  const enabledOptions = useMemo(() => filtered.filter((o) => !o.disabled), [filtered]);

  const positionMenu = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 6;
    const viewportH = window.innerHeight;
    const spaceBelow = viewportH - rect.bottom;
    const spaceAbove = rect.top;
    const preferredMax = 256;
    const placement: "bottom" | "top" =
      spaceBelow < 200 && spaceAbove > spaceBelow ? "top" : "bottom";
    const maxHeight = Math.min(
      preferredMax,
      placement === "bottom" ? spaceBelow - gap - 8 : spaceAbove - gap - 8,
    );
    const top =
      placement === "bottom" ? rect.bottom + gap : rect.top - gap - Math.max(maxHeight, 120);
    setMenuStyle({
      top: Math.max(8, top),
      left: rect.left,
      width: rect.width,
      maxHeight: Math.max(120, maxHeight),
      placement,
    });
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setSearch("");
    setMenuStyle(null);
  }, []);

  const pick = useCallback(
    (opt: SelectOption) => {
      if (opt.disabled) return;
      onChange(opt.value);
      close();
    },
    [onChange, close],
  );

  useLayoutEffect(() => {
    if (!open) return;
    positionMenu();
    const onResize = () => positionMenu();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open, positionMenu, filtered.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    const onScroll = (e: Event) => {
      const t = e.target as Node | null;
      if (menuRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    const onMouse = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      close();
    };
    document.addEventListener("mousedown", onMouse);
    return () => document.removeEventListener("mousedown", onMouse);
  }, [open, close]);

  useEffect(() => {
    if (open && showSearch) {
      const timer = window.setTimeout(() => searchRef.current?.focus(), 0);
      return () => window.clearTimeout(timer);
    }
    if (!open) setSearch("");
  }, [open, showSearch]);

  useEffect(() => {
    if (!open) return;
    setHighlight(0);
  }, [open, search, filtered]);

  const onTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen((o) => !o);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      else setHighlight((h) => Math.min(h + 1, Math.max(0, enabledOptions.length - 1)));
    }
    if (e.key === "ArrowUp" && open) {
      e.preventDefault();
      setHighlight((h) => Math.max(0, h - 1));
    }
    if (e.key === "Enter" && open && enabledOptions[highlight]) {
      e.preventDefault();
      pick(enabledOptions[highlight]);
    }
  };

  const sizeClass =
    size === "sm"
      ? "h-8 py-1.5 px-2.5 text-xs"
      : "h-10 py-2 px-3.5 text-sm";

  const hasWidthClass = /\b(w|min-w|max-w)-/.test(className);
  const wrapperClass = `${hasWidthClass ? "" : "w-full"} ${className}`.trim();

  const menu =
    open && menuStyle
      ? createPortal(
          <div
            ref={menuRef}
            role="listbox"
            id={`${id}-listbox`}
            className="fixed z-[9999] overflow-hidden rounded-xl border border-slate-200/90 bg-white py-1.5 shadow-xl shadow-slate-900/10"
            style={{
              top: menuStyle.top,
              left: menuStyle.left,
              width: menuStyle.width,
              maxHeight: menuStyle.maxHeight,
            }}
          >
            {showSearch && (
              <div className="border-b border-slate-100 px-2 pb-2 pt-1">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden
                  />
                  <input
                    ref={searchRef}
                    type="text"
                    autoComplete="off"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar..."
                    className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-8 text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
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
            <ul className="max-h-[inherit] overflow-y-auto py-0.5">
              {filtered.length === 0 ? (
                <li className="px-3.5 py-3 text-center text-sm text-slate-500">Sin resultados</li>
              ) : (
                filtered.map((opt) => {
                  const isSelected = selected && sameValue(selected.value, opt.value);
                  const isHighlighted =
                    enabledOptions[highlight] && sameValue(enabledOptions[highlight].value, opt.value);
                  return (
                    <li key={`${String(opt.value)}-${opt.label}`}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={Boolean(isSelected)}
                        disabled={opt.disabled}
                        onClick={() => pick(opt)}
                        className={`mx-1.5 flex w-[calc(100%-0.75rem)] cursor-pointer items-center justify-between gap-2 rounded-lg px-3.5 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          isSelected
                            ? "bg-rose-50/90 font-semibold text-rose-700"
                            : isHighlighted
                              ? "bg-slate-50 text-slate-900"
                              : "text-slate-800 hover:bg-slate-50 hover:text-slate-900"
                        }`}
                      >
                        <span className="min-w-0 text-left">
                          <span className="block truncate">{opt.label}</span>
                          {opt.sublabel ? (
                            <span className="block truncate text-xs text-slate-500">{opt.sublabel}</span>
                          ) : null}
                        </span>
                        {isSelected ? <Check className="h-4 w-4 shrink-0 text-rose-600" aria-hidden /> : null}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className={wrapperClass}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-listbox` : undefined}
        onClick={() => !disabled && setOpen((o) => !o)}
        onKeyDown={onTriggerKeyDown}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border font-medium transition-colors ${
          disabled
            ? "cursor-not-allowed border-slate-200/80 bg-slate-50 text-slate-400"
            : open
              ? "border-rose-500 bg-white text-slate-800 ring-2 ring-rose-500/15"
              : "border-slate-200 bg-white text-slate-800 hover:border-slate-300"
        } ${sizeClass}`}
      >
        <span className={`min-w-0 flex-1 truncate text-left ${selected ? "" : "font-normal text-slate-400"}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden
        />
      </button>
      {menu}
    </div>
  );
}