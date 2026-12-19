import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Clock, Download, FileSpreadsheet, MapPin, Stethoscope, User, X } from "lucide-react";

import { formatDigiturnoDateTimeSecondsBogota } from "../../../lib/dateBogota";
import { formatDurationMinutesSeconds } from "../../../lib/formatDuration";
import { downloadTrazabilidadPacienteModalExcel } from "../../../lib/trazabilidadPacientesExcel";
import {
  esAutorizacionesAtendido,
  esLlamadoPrevioFicha,
  esOrigenLlamadorManual,
  esOrigenOracleCitest,
  TRAZABILIDAD_ATENDIDO_MEDICO,
  TRAZABILIDAD_PENDIENTE_MEDICO,
} from "../../../lib/trazabilidadEstado";
import {
  esRolAutorizaciones,
  etiquetaAtencionOperador,
  tituloAtencionVentanilla,
} from "../../../lib/ventanillaRol";
import type { DigiturnoTrazabilidadPaciente } from "../../../types";

function fmtDt(iso: string | null | undefined): string {
  return iso ? formatDigiturnoDateTimeSecondsBogota(iso) : "—";
}

function EstadoBadgeModal({ estado }: { estado: string }) {
  if (esAutorizacionesAtendido(estado)) {
    return (
      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
        Atendido (Autorizaciones)
      </span>
    );
  }
  if (estado === TRAZABILIDAD_ATENDIDO_MEDICO) {
    return (
      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
        Atendido
      </span>
    );
  }
  return (
    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
      Pendiente médico
    </span>
  );
}

function facturadorLabel(p: DigiturnoTrazabilidadPaciente): string {
  if (p.facturador_nombre && p.facturador_usuario) {
    return `${p.facturador_nombre} (@${p.facturador_usuario})`;
  }
  return p.facturador_nombre ?? (p.facturador_usuario ? `@${p.facturador_usuario}` : "—");
}

function recepcionLabel(p: DigiturnoTrazabilidadPaciente): string {
  if (p.recepcionista_nombre && p.recepcionista_usuario) {
    return `${p.recepcionista_nombre} (@${p.recepcionista_usuario})`;
  }
  return p.recepcionista_nombre ?? (p.recepcionista_usuario ? `@${p.recepcionista_usuario}` : "—");
}

function DetalleModalSkeleton() {
  return (
    <div className="animate-pulse space-y-6">
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-xl bg-slate-200/80 h-28" />
        ))}
      </div>
      <div className="space-y-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-3">
            <div className="h-8 w-8 shrink-0 rounded-full bg-slate-200" />
            <div className="flex-1 space-y-2 pt-1">
              <div className="h-4 w-48 rounded bg-slate-200" />
              <div className="h-3 w-72 rounded bg-slate-100" />
              <div className="h-3 w-56 rounded bg-slate-100" />
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-xl bg-slate-100 p-4 space-y-2.5">
        <div className="h-4 w-40 rounded bg-slate-200" />
        <div className="h-3 w-full rounded bg-slate-200/80" />
        <div className="h-3 w-5/6 rounded bg-slate-200/60" />
      </div>
    </div>
  );
}

export function TrazabilidadPacienteDetalleModal({
  open,
  initialTurnoId,
  fichasPaciente,
  loadingDetalle = false,
  onClose,
}: {
  open: boolean;
  initialTurnoId: number | null;
  fichasPaciente: DigiturnoTrazabilidadPaciente[];
  loadingDetalle?: boolean;
  onClose: () => void;
}) {
  const siblings = useMemo(() => {
    if (!open || fichasPaciente.length === 0) return [];
    if (initialTurnoId == null) return fichasPaciente;
    const seed = fichasPaciente.find((p) => p.turno_id === initialTurnoId);
    return seed ? fichasPaciente : fichasPaciente;
  }, [open, initialTurnoId, fichasPaciente]);

  const [activeTurnoId, setActiveTurnoId] = useState<number | null>(null);

  useEffect(() => {
    if (open && initialTurnoId != null) setActiveTurnoId(initialTurnoId);
  }, [open, initialTurnoId]);

  const p = useMemo(
    () => siblings.find((r) => r.turno_id === activeTurnoId) ?? siblings[0] ?? null,
    [siblings, activeTurnoId],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open || !p) return null;

  const displayNombre = p.paciente_nombre?.trim() || "Paciente sin nombre registrado";
  const tiempoTotalSeg = p.tiempo_total_seg;
  const cicloAutorizaciones = esAutorizacionesAtendido(p.estado_trazabilidad);
  const pendienteMed = p.estado_trazabilidad === TRAZABILIDAD_PENDIENTE_MEDICO;
  const letraEps = [p.letra?.trim(), p.eps_nombre?.trim()].filter(Boolean).join(" · ") || "—";

  const medicoBadges: string[] = [];
  if (!cicloAutorizaciones) {
    if (pendienteMed) {
      medicoBadges.push("En espera de llamado médico");
    } else if (esLlamadoPrevioFicha(p)) {
      medicoBadges.push("Llamado previo a emisión/facturación de esta ficha");
      if (p.aviso_blindaje?.trim()) {
        medicoBadges.push(p.aviso_blindaje.trim());
      }
    } else {
      if (p.demora_facturacion_medico_seg != null) {
        medicoBadges.push(
          `Espera desde facturación: ${formatDurationMinutesSeconds(p.demora_facturacion_medico_seg)}`,
        );
      }
      if (tiempoTotalSeg != null) {
        medicoBadges.push(`Tiempo total: ${formatDurationMinutesSeconds(tiempoTotalSeg)}`);
      }
    }
  }

  const timeline: {
    title: string;
    time: string;
    detail: string;
    badges: string[];
  }[] = [
    {
      title: "Emisión en Recepción",
      time: fmtDt(p.hora_recepcion),
      detail: `${p.sede_nombre}${p.sala_nombre ? ` · ${p.sala_nombre}` : ""} · ${letraEps}${p.prioridad_nombre ? ` · ${p.prioridad_nombre}` : ""}`,
      badges:
        p.demora_recepcion_facturacion_seg != null
          ? [
              cicloAutorizaciones
                ? `Rec. → Autorizaciones: ${formatDurationMinutesSeconds(p.demora_recepcion_facturacion_seg)}`
                : `Espera facturación: ${formatDurationMinutesSeconds(p.demora_recepcion_facturacion_seg)}`,
            ]
          : [],
    },
    {
      title: tituloAtencionVentanilla(p.facturador_rol),
      time: fmtDt(p.hora_facturacion ?? p.hora_inicio_facturacion),
      detail: [
        p.ventanilla_nombre ?? "Ventanilla no registrada",
        `${etiquetaAtencionOperador(p.facturador_rol, facturadorLabel(p))}`,
        p.hora_fin_facturacion ? `Fin: ${fmtDt(p.hora_fin_facturacion)}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      badges: [
        ...(p.tiempo_atencion_facturacion_seg != null
          ? [`Duración atención: ${formatDurationMinutesSeconds(p.tiempo_atencion_facturacion_seg)}`]
          : []),
        ...(cicloAutorizaciones && tiempoTotalSeg != null
          ? [`Tiempo total: ${formatDurationMinutesSeconds(tiempoTotalSeg)}`]
          : []),
      ],
    },
    ...(!cicloAutorizaciones && !esOrigenOracleCitest(p.origen_atencion)
      ? [
          {
            title: esLlamadoPrevioFicha(p)
              ? "Llamado médico (previo a esta ficha)"
              : esOrigenLlamadorManual(p.origen_atencion)
                ? "Llamado y Atención Médica (nombre manual)"
                : "Llamado y Atención Médica",
            time: p.hora_llamado_medico ? fmtDt(p.hora_llamado_medico) : "Pendiente de llamado",
            detail: [
              p.medico_nombre ? `Médico: ${p.medico_nombre}` : "Médico no asignado",
              p.consultorio_nombre ? `Consultorio ${p.consultorio_nombre}` : null,
            ]
              .filter(Boolean)
              .join(" · "),
            badges: medicoBadges,
          },
        ]
      : []),
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trazabilidad-paciente-titulo"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[min(92vh,900px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 id="trazabilidad-paciente-titulo" className="text-lg font-semibold text-slate-900">
              Trazabilidad detallada del paciente
            </h2>
            <p className="mt-1 truncate text-base font-semibold text-slate-800">{displayNombre}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                Cédula {p.cedula || "—"}
              </span>
              <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                {p.sede_nombre}
              </span>
              <span className="rounded-lg bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700">{p.ficha}</span>
              <EstadoBadgeModal estado={p.estado_trazabilidad} />
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!loadingDetalle && siblings.length > 1 && (
          <div className="flex flex-wrap gap-2 border-b border-slate-100 bg-slate-50/80 px-5 py-3">
            <span className="self-center text-xs font-medium text-slate-500">Fichas del paciente:</span>
            {siblings.map((s) => (
              <button
                key={s.turno_id}
                type="button"
                onClick={() => setActiveTurnoId(s.turno_id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  s.turno_id === p.turno_id
                    ? "bg-rose-600 text-white shadow-sm"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-rose-50"
                }`}
              >
                {s.ficha}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loadingDetalle ? (
            <DetalleModalSkeleton />
          ) : (
            <>
          <div className="grid gap-3 sm:grid-cols-2">
            <article className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <MapPin className="h-3.5 w-3.5" />
                Origen / Recepción
              </h3>
              <dl className="mt-2 space-y-1 text-sm text-slate-700">
                <div>
                  <dt className="text-xs text-slate-500">Sede / Sala</dt>
                  <dd className="font-medium">
                    {p.sede_nombre}
                    {p.sala_nombre ? ` · ${p.sala_nombre}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Letra / EPS · Prioridad</dt>
                  <dd>
                    {letraEps}
                    {p.prioridad_nombre ? ` · ${p.prioridad_nombre}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Recepción</dt>
                  <dd>{recepcionLabel(p)}</dd>
                </div>
              </dl>
            </article>

            <article className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 ring-1 ring-rose-100">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-rose-800">
                <User className="h-3.5 w-3.5" />
                {esRolAutorizaciones(p.facturador_rol) ? "Autorizaciones" : "Facturación"}
              </h3>
              <dl className="mt-2 space-y-1 text-sm text-slate-800">
                <div>
                  <dt className="text-xs text-rose-700/80">
                    {esRolAutorizaciones(p.facturador_rol) ? "Atendido por" : "Facturado por"}
                  </dt>
                  <dd className="font-semibold">{facturadorLabel(p)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-rose-700/80">Ventanilla</dt>
                  <dd>{p.ventanilla_nombre ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-rose-700/80">Atención</dt>
                  <dd>
                    {fmtDt(p.hora_facturacion ?? p.hora_inicio_facturacion)}
                    {p.tiempo_atencion_facturacion_seg != null && (
                      <span className="ml-1 text-xs font-medium text-rose-700">
                        ({formatDurationMinutesSeconds(p.tiempo_atencion_facturacion_seg)})
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </article>

            {!cicloAutorizaciones && esOrigenOracleCitest(p.origen_atencion) ? (
              <article className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 sm:col-span-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-teal-900">
                  Respaldo desde agenda Oracle (sin cruce en Llamador)
                </h3>
                <p className="mt-2 text-sm text-teal-900/90">
                  No se encontró registro de este paciente en el Llamador. Se blindó con CNCIT para identificar al
                  médico tratante.
                </p>
                <dl className="mt-3 grid gap-2 text-sm text-slate-800 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-teal-800/80">Médico</dt>
                    <dd className="font-semibold">{p.medico_nombre ?? "—"}</dd>
                  </div>
                  {p.citest ? (
                    <div>
                      <dt className="text-xs text-teal-800/80">Estado cita</dt>
                      <dd>CITEST: {p.citest}</dd>
                    </div>
                  ) : null}
                  {p.cithor_texto ? (
                    <div>
                      <dt className="text-xs text-teal-800/80">Hora de cita (CITHOR)</dt>
                      <dd>{p.cithor_texto}</dd>
                    </div>
                  ) : null}
                  {p.citdur_texto ? (
                    <div>
                      <dt className="text-xs text-teal-800/80">Duración cita (CITDUR)</dt>
                      <dd>{p.citdur_texto}</dd>
                    </div>
                  ) : null}
                </dl>
              </article>
            ) : null}

            {!cicloAutorizaciones && !esOrigenOracleCitest(p.origen_atencion) ? (
              <article className="rounded-xl border border-slate-200 bg-white p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <Stethoscope className="h-3.5 w-3.5" />
                  Atención Médica
                </h3>
                <dl className="mt-2 space-y-1 text-sm text-slate-700">
                  <div>
                    <dt className="text-xs text-slate-500">Médico</dt>
                    <dd className="font-medium">{p.medico_nombre ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Consultorio</dt>
                    <dd>{p.consultorio_nombre ? `Consultorio ${p.consultorio_nombre}` : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Llamado</dt>
                    <dd>
                      {p.hora_llamado_medico ? fmtDt(p.hora_llamado_medico) : "Pendiente"}
                      {esLlamadoPrevioFicha(p) ? (
                        <span className="mt-1 block text-xs font-medium text-slate-600">
                          Llamado previo — registrado en el Llamador antes de emitir o facturar esta ficha.
                        </span>
                      ) : !pendienteMed && p.demora_facturacion_medico_seg != null ? (
                        <span className="ml-1 text-xs text-slate-500">
                          (espera {formatDurationMinutesSeconds(p.demora_facturacion_medico_seg)})
                        </span>
                      ) : null}
                    </dd>
                  </div>
                </dl>
              </article>
            ) : null}

            {!esOrigenOracleCitest(p.origen_atencion) ? (
              <article className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-800">
                  <Clock className="h-3.5 w-3.5" />
                  Tiempo total
                </h3>
                <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-900">
                  {esLlamadoPrevioFicha(p)
                    ? "—"
                    : pendienteMed || tiempoTotalSeg == null
                      ? "En curso"
                      : formatDurationMinutesSeconds(tiempoTotalSeg)}
                </p>
                <p className="mt-1 text-xs text-emerald-800/80">
                  {cicloAutorizaciones
                    ? "Desde recepción hasta cierre en Autorizaciones"
                    : "Desde emisión de ficha hasta llamado médico"}
                </p>
              </article>
            ) : null}
          </div>

          <h3 className="mt-6 text-sm font-semibold text-slate-800">
            {esOrigenOracleCitest(p.origen_atencion) ? "Tiempos Digiturno" : "Línea de tiempo"}
          </h3>
          <ol className="relative mt-4 space-y-0 border-l-2 border-rose-200 pl-6">
            {timeline.map((step, idx) => (
              <li key={step.title} className={`relative pb-6 ${idx === timeline.length - 1 ? "pb-0" : ""}`}>
                <span className="absolute -left-[1.35rem] top-1 flex h-3 w-3 rounded-full bg-rose-500 ring-4 ring-white" />
                <p className="text-sm font-semibold text-slate-900">{step.title}</p>
                <p className="text-xs font-medium tabular-nums text-slate-600">{step.time}</p>
                <p className="mt-0.5 text-sm text-slate-600">{step.detail}</p>
                {step.badges.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {step.badges.map((badge) => (
                      <span
                        key={badge}
                        className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700"
                      >
                        {badge}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>
            </>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/80 px-5 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cerrar
          </button>
          <button
            type="button"
            disabled={loadingDetalle}
            onClick={() => downloadTrazabilidadPacienteModalExcel(siblings, p.cedula, p.ficha)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden />
            Descargar Excel del paciente (.xlsx)
            <Download className="h-3.5 w-3.5 opacity-80" aria-hidden />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}