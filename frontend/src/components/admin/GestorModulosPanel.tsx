import { useMemo, useState } from "react";

import {
  ADMIN_MODULE_CATALOG,
  modulosPorSistema,
  type AdminSistema,
} from "../../lib/adminModules";

type Props = {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
};

function groupByCategoria(items: typeof ADMIN_MODULE_CATALOG) {
  const map = new Map<string, typeof ADMIN_MODULE_CATALOG>();
  for (const m of items) {
    const list = map.get(m.categoria) ?? [];
    list.push(m);
    map.set(m.categoria, list);
  }
  return map;
}

function countSelectedInSistema(value: string[], sistema: AdminSistema): { selected: number; total: number } {
  const items = modulosPorSistema(sistema);
  const keys = new Set(value);
  const selected = items.filter((m) => keys.has(m.modulo_key)).length;
  return { selected, total: items.length };
}

function ModuleToggle({
  active,
  disabled,
  onChange,
  id,
}: {
  active: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  id: string;
}) {
  return (
    <label htmlFor={id} className={`relative inline-flex h-7 w-12 shrink-0 ${disabled ? "opacity-50" : "cursor-pointer"}`}>
      <input
        id={id}
        type="checkbox"
        className="peer sr-only"
        checked={active}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="absolute inset-0 rounded-full bg-gray-200 transition peer-checked:bg-rose-600" />
      <span className="absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
    </label>
  );
}

function SistemaModulesGrid({
  sistema,
  value,
  onChange,
  disabled,
}: {
  sistema: AdminSistema;
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const items = useMemo(() => modulosPorSistema(sistema), [sistema]);
  const byCat = useMemo(() => groupByCategoria(items), [items]);
  const set = useMemo(() => new Set(value), [value]);

  const setKeys = (keys: string[], on: boolean) => {
    const next = new Set(value);
    for (const k of keys) {
      if (on) next.add(k);
      else next.delete(k);
    }
    onChange([...next]);
  };

  const allKeys = items.map((m) => m.modulo_key);

  return (
    <div className="space-y-5">
      {[...byCat.entries()].map(([categoria, mods]) => (
        <div key={categoria}>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{categoria}</p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
            {mods.map((m) => {
              const active = set.has(m.modulo_key);
              const inputId = `gestor-mod-${sistema}-${m.modulo_key}`;
              return (
                <li key={m.modulo_key}>
                  <div
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
                      active ? "border-rose-200 bg-rose-50/40" : "border-gray-200 bg-white"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-gray-800">{m.nombre}</p>
                      <p className="truncate text-xs text-gray-400">{m.ruta}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`text-xs font-medium ${active ? "text-rose-600" : "text-gray-400"}`}
                      >
                        {active ? "Activo" : "Inactivo"}
                      </span>
                      <ModuleToggle
                        id={inputId}
                        active={active}
                        disabled={disabled}
                        onChange={(on) => setKeys([m.modulo_key], on)}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <div className="flex justify-end gap-2 text-xs sm:hidden">
        <button
          type="button"
          disabled={disabled}
          className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 font-medium text-rose-600 disabled:opacity-50"
          onClick={() => setKeys(allKeys, true)}
        >
          Activar todos
        </button>
        <button
          type="button"
          disabled={disabled}
          className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 font-medium text-slate-600 disabled:opacity-50"
          onClick={() => setKeys(allKeys, false)}
        >
          Desactivar todos
        </button>
      </div>
    </div>
  );
}

export function GestorModulosPanel({ value, onChange, disabled }: Props) {
  const [tab, setTab] = useState<AdminSistema>("LLAMADOR");

  const llamadorCounts = useMemo(() => countSelectedInSistema(value, "LLAMADOR"), [value]);
  const digiturnoCounts = useMemo(() => countSelectedInSistema(value, "DIGITURNO"), [value]);

  const items = useMemo(() => modulosPorSistema(tab), [tab]);
  const allKeys = items.map((m) => m.modulo_key);

  const setKeys = (keys: string[], on: boolean) => {
    const next = new Set(value);
    for (const k of keys) {
      if (on) next.add(k);
      else next.delete(k);
    }
    onChange([...next]);
  };

  return (
    <section className="space-y-4">
      <p className="text-sm font-semibold text-slate-800">
        Acceso a Módulos del Panel Admin (Llamador y Digiturno)
      </p>

      <div className="flex flex-col gap-3 border-b border-gray-200 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <div className="flex rounded-xl border border-gray-200 bg-white p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setTab("LLAMADOR")}
              className={`rounded-lg px-3 py-2 transition-colors ${
                tab === "LLAMADOR" ? "bg-rose-50 text-rose-600" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Módulos de Llamador ({llamadorCounts.selected}/{llamadorCounts.total})
            </button>
            <button
              type="button"
              onClick={() => setTab("DIGITURNO")}
              className={`rounded-lg px-3 py-2 transition-colors ${
                tab === "DIGITURNO" ? "bg-rose-50 text-rose-600" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Módulos de Digiturno ({digiturnoCounts.selected}/{digiturnoCounts.total})
            </button>
          </div>
        </div>
        <div className="hidden items-center gap-2 sm:flex">
          <button
            type="button"
            disabled={disabled}
            className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
            onClick={() => setKeys(allKeys, true)}
          >
            Activar todos
          </button>
          <button
            type="button"
            disabled={disabled}
            className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            onClick={() => setKeys(allKeys, false)}
          >
            Desactivar todos
          </button>
        </div>
      </div>

      <SistemaModulesGrid sistema={tab} value={value} onChange={onChange} disabled={disabled} />
    </section>
  );
}