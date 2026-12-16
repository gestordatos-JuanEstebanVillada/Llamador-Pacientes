/** Pie de paginación uniforme (Producción Facturación / Autorizaciones). */
export function ProduccionTablaPaginationBar({
  total,
  page,
  pageSize,
  onPageChange,
  ariaLabel,
  itemLabel = "registros",
  className = "",
}: {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (p: number) => void;
  ariaLabel: string;
  itemLabel?: string;
  className?: string;
}) {
  const totalPages = total === 0 ? 1 : Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = total === 0 ? 0 : Math.min(safePage * pageSize, total);

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 ${className}`}
    >
      <p>
        {total === 0 ? `0 ${itemLabel}` : `Mostrando ${start}–${end} de ${total} ${itemLabel}`}
      </p>
      <nav className="flex items-center gap-2" aria-label={ariaLabel}>
        <button
          type="button"
          disabled={safePage <= 1 || total === 0}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Anterior
        </button>
        <span className="min-w-[2.75rem] text-center text-xs font-semibold tabular-nums text-slate-700">
          {safePage} / {totalPages}
        </span>
        <button
          type="button"
          disabled={safePage >= totalPages || total === 0}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Siguiente
        </button>
      </nav>
    </div>
  );
}

export function slicePaginated<T>(items: T[], page: number, pageSize: number): T[] {
  const totalPages = items.length === 0 ? 1 : Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  return items.slice((safePage - 1) * pageSize, safePage * pageSize);
}