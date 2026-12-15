import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Outlet } from "react-router-dom";

import { CustomSelect } from "../../ui/CustomSelect";
import { todayIsoBogota } from "../../../lib/dateBogota";
import type { Sede } from "../../../types";

export type TrazabilidadOutletContext = {
  token: string;
  sedes: Sede[];
  fechaInicio: string;
  fechaFin: string;
  sedeId: number | "";
  refreshNonce: number;
  /** True solo tras pulsar Actualizar (invalida caché backend 30s). */
  refreshForce: boolean;
};

const labelInputClass =
  "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100";

export function TrazabilidadDigiturnoLayout({ token, sedes }: { token: string; sedes: Sede[] }) {
  const [fechaInicio, setFechaInicio] = useState(todayIsoBogota());
  const [fechaFin, setFechaFin] = useState(todayIsoBogota());
  const [sedeId, setSedeId] = useState<number | "">("");
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [refreshForce, setRefreshForce] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const outletCtx: TrazabilidadOutletContext = {
    token,
    sedes,
    fechaInicio,
    fechaFin,
    sedeId,
    refreshNonce,
    refreshForce,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <label className="text-sm font-medium text-slate-600">
          Desde
          <input
            type="date"
            className={labelInputClass}
            value={fechaInicio}
            onChange={(e) => {
              setRefreshForce(false);
              setFechaInicio(e.target.value);
            }}
          />
        </label>
        <label className="text-sm font-medium text-slate-600">
          Hasta
          <input
            type="date"
            className={labelInputClass}
            value={fechaFin}
            onChange={(e) => {
              setRefreshForce(false);
              setFechaFin(e.target.value);
            }}
          />
        </label>
        <label className="min-w-[200px] flex-1 text-sm font-medium text-slate-600 sm:max-w-xs">
          Sede
          <CustomSelect
            className="mt-1"
            value={sedeId}
            placeholder="Todas las sedes"
            options={[
              { value: "", label: "Todas las sedes" },
              ...sedes.map((s) => ({ value: s.id, label: s.nombre })),
            ]}
            onChange={(v) => {
              setRefreshForce(false);
              setSedeId(v === "" ? "" : Number(v));
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setRefreshing(true);
            setRefreshForce(true);
            setRefreshNonce((n) => n + 1);
            window.setTimeout(() => setRefreshing(false), 400);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-rose-700"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
          Actualizar
        </button>
      </div>

      <Outlet context={outletCtx} />
    </div>
  );
}