import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export const LIMITE_VISIBLE_SALA = 3;

export function salaKeyFor(sedeId: number, salaId: number): string {
  return `${sedeId}-${salaId}`;
}

export function useSalasExpandidas(sedeId: number | "", salaId: number | "") {
  const [salasExpandidas, setSalasExpandidas] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSalasExpandidas({});
  }, [sedeId, salaId]);

  const toggleExpandirSala = useCallback((key: string) => {
    setSalasExpandidas((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const expandirSala = useCallback((key: string) => {
    setSalasExpandidas((prev) => ({ ...prev, [key]: true }));
  }, []);

  return { salasExpandidas, toggleExpandirSala, expandirSala };
}

const expandButtonClass =
  "mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50/50 hover:text-rose-600";

export function ListaItemsSalaColapsable<T>({
  items,
  itemKey,
  estaExpandida,
  onToggleExpand,
  onDragOverExpand,
  renderItem,
  labelMas,
}: {
  items: T[];
  itemKey: (item: T) => string | number;
  estaExpandida: boolean;
  onToggleExpand: () => void;
  /** Mantiene la sala expandida al arrastrar letras sobre el botón “Ver más”. */
  onDragOverExpand?: () => void;
  renderItem: (item: T) => ReactNode;
  labelMas: (ocultos: number) => string;
}) {
  const showToggle = items.length > LIMITE_VISIBLE_SALA;
  const visibles =
    showToggle && !estaExpandida ? items.slice(0, LIMITE_VISIBLE_SALA) : items;
  const ocultos = items.length - LIMITE_VISIBLE_SALA;

  return (
    <div className="space-y-2">
      {visibles.map((item) => (
        <div key={itemKey(item)}>{renderItem(item)}</div>
      ))}
      {showToggle ? (
        <button
          type="button"
          onClick={onToggleExpand}
          onDragOver={(e) => {
            e.preventDefault();
            onDragOverExpand?.();
          }}
          className={expandButtonClass}
        >
          {estaExpandida ? (
            <>
              Mostrar menos
              <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden />
            </>
          ) : (
            <>
              {labelMas(ocultos)}
              <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
            </>
          )}
        </button>
      ) : null}
    </div>
  );
}