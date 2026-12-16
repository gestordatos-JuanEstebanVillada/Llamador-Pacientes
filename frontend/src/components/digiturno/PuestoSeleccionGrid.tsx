export type PuestoSeleccionItem = {
  id: number;
  titulo: string;
  tituloCompleto?: string;
  libre: boolean;
  /** Si false, la tarjeta no se puede elegir (por defecto = libre). */
  seleccionable?: boolean;
  esMio?: boolean;
  ocupante?: string | null;
};

export function PuestoSeleccionGrid({
  items,
  selectedId,
  onSelect,
}: {
  items: PuestoSeleccionItem[];
  selectedId: number | "";
  onSelect: (id: number) => void;
}) {
  return (
    <div className="mt-2 grid max-h-52 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
      {items.map((item) => {
        const libre = item.libre;
        const seleccionable = item.seleccionable ?? libre;
        const selected = selectedId === item.id;
        const esMia = Boolean(item.esMio);
        const estadoLibre = libre ? (esMia ? "Tu puesto" : "Libre") : item.ocupante?.trim() || "Ocupada";

        return (
          <button
            key={item.id}
            type="button"
            disabled={!seleccionable}
            title={item.tituloCompleto ?? item.titulo}
            onClick={() => onSelect(item.id)}
            className={`flex min-h-[54px] flex-col justify-between rounded-xl border px-2.5 py-2 text-left transition-colors ${
              selected
                ? "border-rose-500 bg-rose-50/70 text-slate-900 ring-1 ring-rose-500"
                : seleccionable
                  ? libre
                    ? "cursor-pointer border-slate-200 bg-white text-slate-800 hover:border-rose-300 hover:bg-slate-50"
                    : "cursor-pointer border-amber-200/90 bg-amber-50/40 text-slate-800 hover:border-amber-300 hover:bg-amber-50/70"
                  : "cursor-not-allowed border-slate-200 bg-slate-50/80 text-slate-600 opacity-75"
            }`}
          >
            <span className="truncate text-sm font-bold leading-tight">{item.titulo}</span>
            <span
              className={`mt-0.5 truncate text-[11px] font-medium leading-tight ${
                libre ? "text-emerald-600" : "text-amber-600"
              }`}
            >
              {estadoLibre}
            </span>
          </button>
        );
      })}
    </div>
  );
}