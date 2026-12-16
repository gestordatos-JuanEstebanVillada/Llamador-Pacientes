import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type {
  ProduccionFacturacionFacturadorRow,
  ProduccionFacturacionUbicacionRow,
} from "../../../types";
import { AdminLoader } from "../AdminLoader";
import { ProduccionFacturadorDetalleModal } from "./ProduccionFacturadorDetalleModal";
import { ProduccionTablaPaginationBar, slicePaginated } from "./ProduccionTablaPaginationBar";

const TABLE_PAGE = 10;

export function ProduccionOperadoresRendimientoSection({
  title,
  usuarioColLabel,
  cerradosColLabel,
  operadores,
  loading,
  fechaInicio,
  fechaFin,
  variant,
}: {
  title: string;
  usuarioColLabel: string;
  cerradosColLabel: string;
  operadores: ProduccionFacturacionFacturadorRow[];
  loading: boolean;
  fechaInicio: string;
  fechaFin: string;
  variant: "facturacion" | "autorizaciones";
}) {
  const [page, setPage] = useState(1);
  const [modalRow, setModalRow] = useState<ProduccionFacturacionFacturadorRow | null>(null);

  useEffect(() => {
    setPage(1);
  }, [operadores.length, fechaInicio, fechaFin]);

  const totalPages = Math.max(1, Math.ceil(operadores.length / TABLE_PAGE) || 1);
  const safePage = Math.min(page, totalPages);
  const tableRows = useMemo(
    () => slicePaginated(operadores, safePage, TABLE_PAGE),
    [operadores, safePage],
  );

  const excelFiltros = useMemo(
    () => ({
      fechaInicio,
      fechaFin,
      sedeNombre: "",
      salaNombre: "",
    }),
    [fechaInicio, fechaFin],
  );

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-4 py-3">
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      </div>
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-3">{usuarioColLabel}</th>
            <th className="px-3 py-3">Sede / Ventanilla</th>
            <th className="px-3 py-3">Total llamados</th>
            <th className="px-3 py-3">{cerradosColLabel}</th>
            <th className="px-3 py-3">No presentados</th>
            <th className="px-3 py-3">Efectividad</th>
            <th className="px-3 py-3">Prom. atención</th>
            <th className="px-3 py-3">Desconexiones</th>
            <th className="px-3 py-3">Tiempo desconectado</th>
            <th className="px-3 py-3">Tiempo productivo</th>
            <th className="px-3 py-3">Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {loading && operadores.length === 0 ? (
            <tr>
              <td colSpan={11} className="p-0">
                <AdminLoader variant="compact" mensaje="Cargando..." subtitulo="" />
              </td>
            </tr>
          ) : tableRows.length === 0 ? (
            <tr>
              <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                Sin usuarios en el rango
              </td>
            </tr>
          ) : (
            tableRows.map((f) => {
              const activo =
                f.pacientes_llamados > 0 || f.facturados > 0 || f.no_presentados > 0 || f.cantidad_desconexiones > 0;
              return (
                <tr key={f.usuario_id} className="align-top text-slate-700">
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => setModalRow(f)}
                      className="text-left font-semibold text-slate-800 hover:text-rose-600 hover:underline"
                    >
                      {f.nombre_completo}
                    </button>
                    <div className="text-xs text-slate-500">@{f.username}</div>
                    <span
                      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        activo ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {activo ? "Activo" : "Sin actividad"}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-xs">
                    <SedeVentanillaCell row={f} />
                  </td>
                  <td className="px-3 py-3 font-semibold tabular-nums">
                    {f.total_llamados}
                    {f.rellamados > 0 && (
                      <span className="ml-1 text-xs font-normal text-slate-500">(+{f.rellamados} rell.)</span>
                    )}
                  </td>
                  <td className="px-3 py-3 tabular-nums">{f.facturados}</td>
                  <td className="px-3 py-3 tabular-nums">{f.no_presentados}</td>
                  <td className="px-3 py-3 tabular-nums">{f.tasa_efectividad_pct}%</td>
                  <td className="px-3 py-3 whitespace-nowrap">{f.tiempo_promedio_atencion_texto ?? "—"}</td>
                  <td className="px-3 py-3 tabular-nums">{f.cantidad_desconexiones}</td>
                  <td className="px-3 py-3 whitespace-nowrap text-amber-800">{f.tiempo_total_desconexion_texto}</td>
                  <td className="px-3 py-3 text-xs">
                    <div className="font-medium">{f.tiempo_total_productivo_texto}</div>
                    <div className="mt-0.5 text-slate-500 tabular-nums">
                      {f.primer_llamado ?? "—"} → {f.ultimo_llamado ?? "—"}
                    </div>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setModalRow(f)}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Ver detalle
                    </button>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>

      <ProduccionTablaPaginationBar
        total={operadores.length}
        page={safePage}
        pageSize={TABLE_PAGE}
        onPageChange={setPage}
        ariaLabel="Paginación operadores"
        itemLabel="usuarios"
        className="border-t border-slate-100 px-3 py-3"
      />

      <ProduccionFacturadorDetalleModal
        open={modalRow != null}
        row={modalRow}
        excelFiltros={excelFiltros}
        variant={variant}
        onClose={() => setModalRow(null)}
      />
    </div>
  );
}

function ventanillaLabel(u: ProduccionFacturacionUbicacionRow): string {
  return u.ventanilla ?? (u.ventanilla_numero ? `Ventanilla ${u.ventanilla_numero}` : "—");
}

type UbicacionesPopoverCoords = {
  left: number;
  top?: number;
  bottom?: number;
  openUp: boolean;
};

const UBICACIONES_POPOVER_MIN_SPACE = 230;

function computeUbicacionesPopoverCoords(buttonEl: HTMLButtonElement): UbicacionesPopoverCoords {
  const rect = buttonEl.getBoundingClientRect();
  const panelWidth = Math.min(320, window.innerWidth - 16);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - panelWidth - 8));
  const spaceBelow = window.innerHeight - rect.bottom;
  const openUp = spaceBelow < UBICACIONES_POPOVER_MIN_SPACE;
  if (openUp) {
    return { left, bottom: window.innerHeight - rect.top + 6, openUp: true };
  }
  return { left, top: rect.bottom + 6, openUp: false };
}

function SedeVentanillaCell({ row }: { row: ProduccionFacturacionFacturadorRow }) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [coords, setCoords] = useState<UbicacionesPopoverCoords | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const ubicaciones = row.ubicaciones ?? [];
  const principal = row.ubicacion_principal ?? ubicaciones[0];

  const closePopover = useCallback(() => {
    setPopoverOpen(false);
    setCoords(null);
  }, []);

  const togglePopover = useCallback(() => {
    if (popoverOpen) {
      closePopover();
      return;
    }
    const el = buttonRef.current;
    if (!el || ubicaciones.length === 0) return;
    setCoords(computeUbicacionesPopoverCoords(el));
    setPopoverOpen(true);
  }, [closePopover, popoverOpen, ubicaciones.length]);

  const reposition = useCallback(() => {
    const el = buttonRef.current;
    if (!el || !popoverOpen) return;
    setCoords(computeUbicacionesPopoverCoords(el));
  }, [popoverOpen]);

  useEffect(() => {
    if (!popoverOpen) return;

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (buttonRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      closePopover();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePopover();
    };

    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && popoverRef.current?.contains(target)) return;
      closePopover();
    };

    window.addEventListener("resize", reposition);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);

    return () => {
      window.removeEventListener("resize", reposition);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [popoverOpen, closePopover, reposition]);

  if (!principal && ubicaciones.length === 0) {
    return (
      <div>
        <div className="text-slate-700">{row.sedes_operadas[0] || "—"}</div>
        <div className="mt-0.5 text-slate-500">{row.ventanillas_operadas[0] || "—"}</div>
      </div>
    );
  }

  const extras = ubicaciones.length > 1 ? ubicaciones.length - 1 : 0;

  const popoverPortal =
    popoverOpen && coords && ubicaciones.length > 0
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Ubicaciones en el período"
            className="fixed z-50 max-h-60 w-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-[11px] shadow-lg sm:w-80"
            style={{
              left: coords.left,
              ...(coords.openUp ? { bottom: coords.bottom } : { top: coords.top }),
            }}
          >
            <p className="mb-2 font-semibold text-slate-800">Ubicaciones en el período</p>
            <ul className="space-y-2">
              {ubicaciones.map((u, i) => (
                <li
                  key={`${u.sede_id}-${u.sala_id}-${u.ventanilla_id}-${i}`}
                  className="rounded-lg bg-slate-50 px-2 py-1.5"
                >
                  <p className="font-medium text-slate-800">{u.sede_nombre}</p>
                  <p className="text-slate-600">
                    {u.sala_nombre} · {ventanillaLabel(u)}
                  </p>
                  <p className="mt-0.5 tabular-nums text-slate-500">
                    {u.llamados} llam. · {u.facturados} autoriz. · {u.no_presentados} no pres.
                  </p>
                </li>
              ))}
            </ul>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <div className="max-w-[14rem]">
        <div className="font-medium text-slate-700">{principal?.sede_nombre || "—"}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-slate-500">
          <span>
            {principal?.sala_nombre || "—"} · {principal ? ventanillaLabel(principal) : "—"}
          </span>
          {extras > 0 && (
            <button
              ref={buttonRef}
              type="button"
              aria-expanded={popoverOpen}
              onClick={togglePopover}
              className="cursor-pointer rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              +{extras} ubicaciones
            </button>
          )}
        </div>
      </div>
      {popoverPortal}
    </>
  );
}