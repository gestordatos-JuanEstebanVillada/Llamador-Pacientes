import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eye, FileSpreadsheet, Search, X } from "lucide-react";
import { useOutletContext } from "react-router-dom";
import toast from "react-hot-toast";

import { api } from "../../../lib/api";
import { formatDigiturnoTimeBogota } from "../../../lib/dateBogota";
import { formatDurationSeconds } from "../../../lib/formatDuration";
import { buildVisiblePages } from "../../../lib/pagination";
import { trazabilidadPacienteMatchesSearch } from "../../../lib/searchText";
import type { DigiturnoTrazabilidadPaciente } from "../../../types";
import type { TrazabilidadOutletContext as Ctx } from "./TrazabilidadDigiturnoLayout";
import { downloadTrazabilidadPacientesListExcel } from "../../../lib/trazabilidadPacientesExcel";
import {
  esAtendidoTrazabilidad,
  esAutorizacionesAtendido,
  esLlamadoPrevioFicha,
  esOrigenLlamadorManual,
  esOrigenOracleCitest,
  esRolAtencionAutorizaciones,
  filaCoincideAreaFiltro,
  rolAtencionFila,
  TRAZABILIDAD_ATENDIDO_MEDICO,
  TRAZABILIDAD_PENDIENTE_MEDICO,
  type TrazabilidadAreaFiltro,
} from "../../../lib/trazabilidadEstado";
import { AdminLoader } from "../AdminLoader";
import { CustomSelect } from "../../ui/CustomSelect";
import { TrazabilidadPacienteDetalleModal } from "./TrazabilidadPacienteDetalleModal";

const ESTADO_OPCIONES = [
  { value: "TODOS", label: "Todos" },
  { value: "ATENDIDO_MEDICO", label: "Atendido" },
  { value: "PENDIENTE_MEDICO", label: "Pendiente médico" },
] as const;

const AREA_OPCIONES: { value: TrazabilidadAreaFiltro; label: string }[] = [
  { value: "TODOS", label: "Todos" },
  { value: "FACTURACION", label: "Facturación" },
  { value: "AUTORIZACIONES", label: "Autorizaciones" },
];

function aplicarFiltrosTrazabilidadPacientes(
  rows: DigiturnoTrazabilidadPaciente[],
  opts: {
    medicoFiltro: number | "";
    estadoFiltro: (typeof ESTADO_OPCIONES)[number]["value"];
    areaFiltro: TrazabilidadAreaFiltro;
    searchQuery: string;
  },
): DigiturnoTrazabilidadPaciente[] {
  let out = rows;
  if (opts.medicoFiltro !== "") {
    out = out.filter((r) => r.medico_id === opts.medicoFiltro);
  }
  if (opts.estadoFiltro === TRAZABILIDAD_ATENDIDO_MEDICO) {
    out = out.filter((r) => esAtendidoTrazabilidad(r.estado_trazabilidad));
  } else if (opts.estadoFiltro === TRAZABILIDAD_PENDIENTE_MEDICO) {
    out = out.filter((r) => r.estado_trazabilidad === TRAZABILIDAD_PENDIENTE_MEDICO);
  }
  if (opts.areaFiltro !== "TODOS") {
    out = out.filter((r) => filaCoincideAreaFiltro(r, opts.areaFiltro));
  }
  const term = opts.searchQuery.trim();
  if (!term) return out;
  return out.filter((row) =>
    trazabilidadPacienteMatchesSearch(row as unknown as Record<string, unknown>, term),
  );
}

function SegmentPills<T extends string>({
  label,
  options,
  value,
  onChange,
  getButtonLabel,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  getButtonLabel?: (op: { value: T; label: string }) => string;
}) {
  return (
    <div className="min-w-0 flex-1">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <div className="flex rounded-xl border border-slate-200 bg-slate-50/80 p-0.5" role="group" aria-label={label}>
        {options.map((op) => (
          <button
            key={op.value}
            type="button"
            onClick={() => onChange(op.value)}
            className={`min-w-0 flex-1 truncate rounded-lg px-2 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              value === op.value
                ? "bg-white text-rose-700 shadow-sm ring-1 ring-slate-200/80"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {getButtonLabel ? getButtonLabel(op) : op.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const PAGE_SIZES = [25, 50, 100] as const;

function fmtHora(iso: string | null): string {
  return iso ? formatDigiturnoTimeBogota(iso) : "—";
}

function DemoraRecFact({ sec }: { sec: number | null }) {
  if (sec == null) return <span className="text-slate-400">—</span>;
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
      {formatDurationSeconds(sec)}
    </span>
  );
}

function DemoraFactMed({
  sec,
  pendiente,
  noAplica,
}: {
  sec: number | null;
  pendiente: boolean;
  noAplica?: boolean;
}) {
  if (noAplica) return <span className="text-slate-400">No aplica</span>;
  if (pendiente || sec == null) return <span className="text-slate-400">Pendiente</span>;
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-md bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
      {formatDurationSeconds(sec)}
    </span>
  );
}

function EstadoBadge({
  estado,
  origenAtencion,
  llamadoPrevio,
}: {
  estado: string;
  origenAtencion?: string | null;
  llamadoPrevio?: boolean | null;
}) {
  if (esAutorizacionesAtendido(estado)) {
    return (
      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
        Atendido (Autorizaciones)
      </span>
    );
  }
  if (estado === TRAZABILIDAD_ATENDIDO_MEDICO) {
    if (esOrigenOracleCitest(origenAtencion)) {
      return (
        <div className="flex flex-col items-start gap-0.5">
          <span
            className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800"
            title="No se cruzó con el Llamador · Blindado vía Oracle (CNCIT.CITEST: T/P)"
          >
            Atendido
          </span>
          <span className="text-[10px] font-medium text-teal-700/90">Respaldo agenda</span>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-start gap-0.5">
        <span
          className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700"
          title={llamadoPrevio ? "Llamador (previo a ficha)" : undefined}
        >
          Atendido
        </span>
        {llamadoPrevio ? (
          <span className="text-[10px] text-slate-500">Llamador (previo a ficha)</span>
        ) : esOrigenLlamadorManual(origenAtencion) ? (
          <span className="text-[10px] text-slate-500">Llamador (manual)</span>
        ) : null}
      </div>
    );
  }
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Pendiente médico</span>
  );
}

function FactMedCell({
  p,
  pendienteMed,
}: {
  p: DigiturnoTrazabilidadPaciente;
  pendienteMed: boolean;
}) {
  if (esLlamadoPrevioFicha(p)) {
    return (
      <div className="text-xs text-slate-600">
        <div className="font-medium whitespace-nowrap text-slate-700">
          {p.hora_facturacion ? fmtHora(p.hora_facturacion) : "—"} →{" "}
          {p.hora_llamado_medico ? fmtHora(p.hora_llamado_medico) : "—"}
        </div>
        <div className="mt-0.5 text-[10px] font-medium text-slate-500">Llamado previo</div>
      </div>
    );
  }
  if (esOrigenOracleCitest(p.origen_atencion)) {
    const hora = p.cithor_texto?.trim();
    return (
      <div className="text-xs text-slate-600">
        <div className="font-medium text-slate-700">
          {hora ? `Cita: ${hora}` : "Solo médico (sin hora)"}
        </div>
        {p.citdur_texto ? (
          <div className="mt-0.5 text-[11px] text-slate-500">Dur. cita: {p.citdur_texto}</div>
        ) : null}
      </div>
    );
  }
  return (
    <>
      <div className="text-xs font-medium whitespace-nowrap text-slate-700">
        {p.hora_facturacion ? fmtHora(p.hora_facturacion) : "—"} →{" "}
        {p.hora_llamado_medico ? fmtHora(p.hora_llamado_medico) : "Pendiente"}
      </div>
      <div className="mt-1">
        <DemoraFactMed sec={p.demora_facturacion_medico_seg} pendiente={pendienteMed} />
      </div>
    </>
  );
}

export function TrazabilidadPacientesView() {
  const { token, fechaInicio, fechaFin, sedeId, refreshNonce, refreshForce } = useOutletContext<Ctx>();
  const [allPacientes, setAllPacientes] = useState<DigiturnoTrazabilidadPaciente[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [loading, setLoading] = useState(false);
  const [estadoFiltro, setEstadoFiltro] = useState<(typeof ESTADO_OPCIONES)[number]["value"]>("TODOS");
  const [areaFiltro, setAreaFiltro] = useState<TrazabilidadAreaFiltro>("TODOS");
  const [medicoFiltro, setMedicoFiltro] = useState<number | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [modalTurnoId, setModalTurnoId] = useState<number | null>(null);
  const [modalFichas, setModalFichas] = useState<DigiturnoTrazabilidadPaciente[]>([]);
  const [modalLoadingDetalle, setModalLoadingDetalle] = useState(false);
  const [exporting, setExporting] = useState(false);
  const detalleAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setPage(1);
  }, [fechaInicio, fechaFin, sedeId, estadoFiltro, areaFiltro, medicoFiltro, pageSize, refreshNonce]);

  const medicoOptions = useMemo(() => {
    const byId = new Map<number, string>();
    for (const p of allPacientes) {
      if (p.medico_id != null && p.medico_nombre) {
        byId.set(p.medico_id, p.medico_nombre);
      }
    }
    return [...byId.entries()]
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [allPacientes]);

  const medicoSelectOptions = useMemo(
    () => [
      { value: "", label: "Todos los médicos" },
      ...medicoOptions.map((m) => ({ value: m.id, label: m.nombre })),
    ],
    [medicoOptions],
  );

  const pageSizeOptions = useMemo(
    () => PAGE_SIZES.map((n) => ({ value: n, label: `${n} / pág.` })),
    [],
  );

  const filtrosCarga = useMemo(
    () => ({
      fechaInicio,
      fechaFin,
      sedeId: sedeId === "" ? undefined : sedeId,
    }),
    [fechaInicio, fechaFin, sedeId],
  );

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    void (async () => {
      try {
        const res = await api.digiturno.trazabilidadPacientes(
          token,
          {
            ...filtrosCarga,
            estado: "TODOS",
            listaCompleta: true,
            refresh: refreshForce,
          },
          { signal: ac.signal },
        );
        if (ac.signal.aborted) return;
        setAllPacientes(res.items ?? res.data ?? []);
      } catch (e) {
        if (ac.signal.aborted) return;
        toast.error(e instanceof Error ? e.message : "Error al cargar pacientes");
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [token, filtrosCarga, refreshNonce, refreshForce]);

  const filtroComun = useMemo(
    () => ({ medicoFiltro, estadoFiltro, searchQuery }),
    [medicoFiltro, estadoFiltro, searchQuery],
  );

  const conteosArea = useMemo(() => {
    const base = aplicarFiltrosTrazabilidadPacientes(allPacientes, {
      ...filtroComun,
      areaFiltro: "TODOS",
    });
    let facturacion = 0;
    let autorizaciones = 0;
    for (const p of base) {
      const rol = rolAtencionFila(p);
      if (rol === "FACTURACION") facturacion += 1;
      else if (rol === "AUTORIZACIONES") autorizaciones += 1;
    }
    return { todos: base.length, facturacion, autorizaciones };
  }, [allPacientes, filtroComun]);

  const registrosFiltrados = useMemo(
    () =>
      aplicarFiltrosTrazabilidadPacientes(allPacientes, {
        ...filtroComun,
        areaFiltro,
      }),
    [allPacientes, filtroComun, areaFiltro],
  );

  const total = registrosFiltrados.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize) || 1);
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);

  const pacientes = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return registrosFiltrados.slice(start, start + pageSize);
  }, [registrosFiltrados, safePage, pageSize]);

  const visiblePages = useMemo(() => buildVisiblePages(safePage, totalPages), [safePage, totalPages]);
  const inicio = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const fin = Math.min(safePage * pageSize, total);

  const abrirDetalle = useCallback(
    (row: DigiturnoTrazabilidadPaciente) => {
      detalleAbortRef.current?.abort();
      const ac = new AbortController();
      detalleAbortRef.current = ac;

      setModalTurnoId(row.turno_id);
      setModalFichas([row]);
      setModalLoadingDetalle(true);

      const ced = row.cedula.trim();
      if (!ced) {
        setModalLoadingDetalle(false);
        return;
      }

      void (async () => {
        try {
          const res = await api.digiturno.trazabilidadPacientesPorCedula(
            token,
            {
              ...filtrosCarga,
              cedula: ced,
              medicoId: medicoFiltro === "" ? undefined : medicoFiltro,
              estado: estadoFiltro,
            },
            { signal: ac.signal },
          );
          if (ac.signal.aborted) return;
          const rows = res.data ?? [];
          setModalFichas(rows.length > 0 ? rows : [row]);
        } catch (e) {
          if (ac.signal.aborted) return;
          const locales = allPacientes.filter((p) => p.cedula.trim() === ced);
          setModalFichas(locales.length > 0 ? locales : [row]);
        } finally {
          if (!ac.signal.aborted) setModalLoadingDetalle(false);
        }
      })();
    },
    [token, filtrosCarga, medicoFiltro, estadoFiltro, areaFiltro, allPacientes],
  );

  const exportarExcel = useCallback(() => {
    setExporting(true);
    try {
      const rows = registrosFiltrados;
      if (rows.length === 0) {
        toast.error("No hay registros para exportar con los filtros actuales");
        return;
      }
      downloadTrazabilidadPacientesListExcel(rows, fechaInicio, fechaFin);
      toast.success(`Exportados ${rows.length.toLocaleString("es-CO")} registros`);
    } finally {
      setExporting(false);
    }
  }, [registrosFiltrados, fechaInicio, fechaFin]);

  const cerrarModalDetalle = useCallback(() => {
    detalleAbortRef.current?.abort();
    detalleAbortRef.current = null;
    setModalTurnoId(null);
    setModalFichas([]);
    setModalLoadingDetalle(false);
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-slate-800">Trazabilidad por paciente</h2>
        <p className="mt-1 text-sm text-slate-500">
          Detalle paciente a paciente con tiempos entre recepción, facturación y llamado médico.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoComplete="off"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar por ficha (ej. S1), paciente o cédula..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-9 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
              />
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setPage(1);
                  }}
                  className="search-clear-btn"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <div className="w-full min-w-[200px] sm:w-auto sm:min-w-[220px]">
            <CustomSelect
              value={medicoFiltro}
              placeholder="Todos los médicos"
              searchable
              disabled={loading && medicoOptions.length === 0}
              options={medicoSelectOptions}
              onChange={(v) => {
                setMedicoFiltro(v === "" ? "" : Number(v));
                setPage(1);
              }}
            />
          </div>
          <div className="w-[7.5rem] shrink-0">
            <CustomSelect
              size="sm"
              value={pageSize}
              options={pageSizeOptions}
              onChange={(v) => setPageSize(Number(v))}
              aria-label="Filas por página"
            />
          </div>
          <button
            type="button"
            disabled={exporting || loading}
            onClick={exportarExcel}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden />
            {exporting ? "Exportando…" : "Exportar Excel"}
          </button>
        </div>
        <div className="mt-3 flex flex-col gap-3 border-t border-slate-100 pt-3 lg:flex-row">
          <SegmentPills
            label="Área en ventanilla"
            options={AREA_OPCIONES}
            value={areaFiltro}
            onChange={(v) => {
              setAreaFiltro(v);
              setPage(1);
            }}
            getButtonLabel={(op) => {
              if (op.value === "TODOS") return "Todos";
              if (op.value === "FACTURACION") {
                return `Facturación (${conteosArea.facturacion.toLocaleString("es-CO")})`;
              }
              return `Autorizaciones (${conteosArea.autorizaciones.toLocaleString("es-CO")})`;
            }}
          />
          <SegmentPills
            label="Estado"
            options={[...ESTADO_OPCIONES]}
            value={estadoFiltro}
            onChange={(v) => {
              setEstadoFiltro(v);
              setPage(1);
            }}
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-3 font-semibold">Ficha</th>
              <th className="px-3 py-3 font-semibold">Paciente</th>
              <th className="px-3 py-3 font-semibold">Cédula</th>
              <th className="px-3 py-3 font-semibold">Rec. → Fact.</th>
              <th className="px-3 py-3 font-semibold">Médico</th>
              <th className="px-3 py-3 font-semibold">Fact. → Médico</th>
              <th className="px-3 py-3 font-semibold">Total</th>
              <th className="px-3 py-3 font-semibold">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading && allPacientes.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-0">
                  <AdminLoader variant="compact" mensaje="Cargando trazabilidad de pacientes..." subtitulo="" />
                </td>
              </tr>
            ) : pacientes.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                  Sin registros
                </td>
              </tr>
            ) : (
              pacientes.map((p) => {
                const esAutAtendido = esAutorizacionesAtendido(p.estado_trazabilidad);
                const pendienteMed = p.estado_trazabilidad === TRAZABILIDAD_PENDIENTE_MEDICO;
                const finRecCol = esAutAtendido
                  ? p.hora_fin_facturacion
                  : p.hora_facturacion;
                return (
                  <tr key={p.turno_id} className="text-slate-700 align-top">
                    <td className="px-3 py-3 font-bold text-rose-600">{p.ficha}</td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => abrirDetalle(p)}
                        className={
                          p.paciente_nombre?.trim()
                            ? "group flex cursor-pointer items-center gap-1.5 text-left font-semibold text-slate-800 hover:text-rose-600 hover:underline"
                            : "group flex cursor-pointer items-center gap-1.5 text-left text-slate-500 underline decoration-dotted hover:text-rose-600"
                        }
                      >
                        <span>{p.paciente_nombre?.trim() ? p.paciente_nombre : "Sin nombre registrado"}</span>
                        <Eye className="h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                      </button>
                      <div className="text-xs text-slate-500">{p.sede_nombre}</div>
                    </td>
                    <td className="px-3 py-3 tabular-nums whitespace-nowrap">
                      {p.cedula?.trim() &&
                      p.cedula.trim().toUpperCase() !== "SIN_CEDULA"
                        ? p.cedula.trim()
                        : "Sin cédula"}
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-xs font-medium whitespace-nowrap text-slate-700">
                        {fmtHora(p.hora_recepcion)} → {finRecCol ? fmtHora(finRecCol) : "Pendiente"}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <DemoraRecFact sec={p.demora_recepcion_facturacion_seg} />
                        {esAutAtendido || esRolAtencionAutorizaciones(p.rol_atencion) ? (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600">
                            Autorizaciones
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      {esAutAtendido ? (
                        <span className="text-slate-400">No aplica</span>
                      ) : (
                        (p.medico_nombre ?? "—")
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {esAutAtendido ? (
                        <span className="text-xs text-slate-400">No aplica</span>
                      ) : (
                        <FactMedCell p={p} pendienteMed={pendienteMed} />
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-bold text-slate-900">
                      {esOrigenOracleCitest(p.origen_atencion) || esLlamadoPrevioFicha(p)
                        ? "—"
                        : p.tiempo_total_seg != null
                          ? formatDurationSeconds(p.tiempo_total_seg)
                          : "—"}
                    </td>
                    <td className="px-3 py-3">
                      <EstadoBadge
                        estado={p.estado_trazabilidad}
                        origenAtencion={p.origen_atencion}
                        llamadoPrevio={p.llamado_previo}
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Mostrando {inicio.toLocaleString("es-CO")}–{fin.toLocaleString("es-CO")} de{" "}
          {total.toLocaleString("es-CO")} pacientes
        </p>
        <nav className="flex flex-wrap items-center justify-end gap-1" aria-label="Paginación">
          <PaginationBtn
            label="Primera página"
            disabled={safePage <= 1 || loading}
            onClick={() => setPage(1)}
          >
            «
          </PaginationBtn>
          <PaginationBtn
            label="Página anterior"
            disabled={safePage <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Anterior
          </PaginationBtn>
          {visiblePages.map((p, idx) =>
            p === "ellipsis" ? (
              <span key={`e-${idx}`} className="px-2 text-slate-400">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                disabled={loading}
                onClick={() => setPage(p)}
                className={`min-w-[2.25rem] rounded-lg px-2 py-1.5 text-sm font-semibold tabular-nums transition-colors ${
                  p === safePage
                    ? "bg-rose-600 text-white shadow-sm"
                    : "border border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
                aria-current={p === safePage ? "page" : undefined}
              >
                {p}
              </button>
            ),
          )}
          <PaginationBtn
            label="Página siguiente"
            disabled={safePage >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Siguiente
          </PaginationBtn>
          <PaginationBtn
            label="Última página"
            disabled={safePage >= totalPages || loading}
            onClick={() => setPage(totalPages)}
          >
            »
          </PaginationBtn>
        </nav>
      </div>

      <TrazabilidadPacienteDetalleModal
        open={modalTurnoId != null}
        initialTurnoId={modalTurnoId}
        fichasPaciente={modalFichas}
        loadingDetalle={modalLoadingDetalle}
        onClose={cerrarModalDetalle}
      />
    </div>
  );
}

function PaginationBtn({
  children,
  disabled,
  onClick,
  label,
}: {
  children: ReactNode;
  disabled: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
    >
      {children}
    </button>
  );
}