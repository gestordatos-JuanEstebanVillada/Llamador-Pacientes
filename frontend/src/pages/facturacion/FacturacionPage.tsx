import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, Navigate } from "react-router-dom";
import { BarChart3, Bell, Coffee, Loader2, PauseCircle, UserSearch, X } from "lucide-react";
import toast from "react-hot-toast";

import {
  InteractiveGuideSwitch,
  type GuideMenuItem,
  type GuideStepItem,
} from "../../components/InteractiveGuideSwitch";
import { BrandLogo } from "../../components/BrandLogo";
import { AdminLoader } from "../../components/admin/AdminLoader";
import { Modal } from "../../components/admin/Modal";
import { CncitPacienteModal } from "../../components/digiturno/CncitPacienteModal";
import { PrioridadTurnoBadge } from "../../components/digiturno/PrioridadTurnoBadge";
import { MiProduccionAutorizacionesModal } from "../../components/facturacion/MiProduccionAutorizacionesModal";
import { PuestoSeleccionGrid } from "../../components/digiturno/PuestoSeleccionGrid";
import { CustomSelect } from "../../components/ui/CustomSelect";
import { esRolAutorizaciones, etiquetaModuloOperativo } from "../../lib/ventanillaRol";
import {
  clearFacturacionConfig,
  clearFacturacionSessionStorage,
  FACTURACION_TURNO_SESSION_PREFIX,
  loadFacturacionConfig,
  getOrCreateFacturacionTabId,
  loadFacturacionDraft,
  saveFacturacionConfig,
  saveFacturacionDraft,
  type FacturacionStoredConfig,
} from "../../constants/storage";
import { useAuth } from "../../context/AuthContext";
import { useDigiturnoColaWs, type DigiturnoColaWsEvent } from "../../hooks/useDigiturnoColaWs";
import { useTabQueueNotifications } from "../../hooks/useTabQueueNotifications";
import { useSedeSalaCatalog } from "../../hooks/useSedeSalaCatalog";
import { ApiHttpError, api } from "../../lib/api";
import { parseDigiturnoTimestamp } from "../../lib/dateBogota";
import { etiquetaPrioridadTurno } from "../../lib/digiturnoPrioridad";
import { formatLlamadoAutomaticoTiempo } from "../../lib/formatLlamadoAutomaticoLabel";
import { ordenarColaFacturacion, esPrioritariaColaFacturacion } from "../../lib/colaFacturacionOrden";
import { filtrarColaParaVentanilla } from "../../lib/colaVentanilla";
import { formatVentanillaLabel } from "../../lib/formatVentanillaLabel";
import type {
  DigiturnoDestinosReasignacion,
  DigiturnoLetraMini,
  DigiturnoTurno,
  DigiturnoVentanilla,
  PacienteDigiturnoConsulta,
} from "../../types";

const MOTIVOS_PAUSA_OPCIONES = [
  { value: "Almuerzo", label: "Almuerzo" },
  { value: "Baño / Pausa personal", label: "Baño / Pausa personal" },
  { value: "Pausa activa", label: "Pausa activa" },
  { value: "Reunión / Otro", label: "Reunión / Otro" },
] as const;

function textoOrigenReasignacion(turno: DigiturnoTurno): string {
  if (turno.ventanilla_origen_nombre?.trim() === "Recepción") {
    return "Recepción";
  }
  const sala = turno.sala_origen_nombre?.trim() || "Otra sala";
  const vent = turno.ventanilla_origen_nombre?.trim()
    ? formatVentanillaLabel(turno.ventanilla_origen_nombre)
    : "Otra ventanilla";
  return `${sala} · ${vent}`;
}

function ReasignacionColaCell({ turno }: { turno: DigiturnoTurno }) {
  if (!turno.es_reasignado) {
    return <span className="text-xs text-slate-400">—</span>;
  }
  const destLabel = turno.ventanilla_destino_nombre
    ? formatVentanillaLabel(turno.ventanilla_destino_nombre)
    : null;
  return (
    <div className="flex max-w-[240px] flex-col gap-1">
      <span className="inline-flex w-fit rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-indigo-800">
        Reasignación
      </span>
      <span className="text-xs leading-snug text-slate-600">Desde: {textoOrigenReasignacion(turno)}</span>
      {destLabel ? (
        <span className="inline-flex w-fit rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900">
          Para: {destLabel}
        </span>
      ) : null}
    </div>
  );
}

function ReasignacionActivaPill({ turno }: { turno: DigiturnoTurno }) {
  if (!turno.es_reasignado) return null;
  return (
    <p className="mt-2 inline-flex flex-wrap items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50/90 px-3 py-1 text-xs font-medium text-indigo-900">
      <span className="font-semibold">Reasignación</span>
      <span className="text-indigo-700">· Desde {textoOrigenReasignacion(turno)}</span>
    </p>
  );
}

const ESTADO_LLAMADO_FACTURACION = "LLAMADO_FACTURACION";
const ESTADO_EN_ATENCION_FACTURACION = "EN_ATENCION_FACTURACION";

const FACTURACION_GUIDE_MENU: GuideMenuItem[] = [
  {
    id: "pausa",
    title: "Cómo colocarse en pausa / ausente",
    subtitle: "Demo: En línea → motivo → Confirmar pausa",
    startStepIndex: 0,
  },
  {
    id: "llamar",
    title: "Cómo llamar y gestionar una ficha",
    startStepIndex: 3,
  },
  {
    id: "liberar",
    title: "Cómo liberar una ventanilla bloqueada",
    startStepIndex: 4,
  },
  {
    id: "consulta",
    title: "Consultar datos del paciente por cédula",
    startStepIndex: 5,
  },
  {
    id: "cola",
    title: "Revisar Cola en vivo",
    startStepIndex: 6,
  },
  {
    id: "letras-ventanilla",
    title: "Ver letras asignadas y Cambiar ventanilla",
    startStepIndex: 7,
  },
];

function buildFacturacionGuideSteps(handlers: {
  abrirPreviewPausa: () => void;
  cerrarPreviewPausa: () => void;
}): GuideStepItem[] {
  const bloqueaClic = true;
  return [
    {
      id: "pausa-botón",
      title: "En línea · Recibiendo fichas",
      element: '[data-tour="fact-estado-conexion"]',
      disableActiveInteraction: bloqueaClic,
      onHighlightStarted: handlers.cerrarPreviewPausa,
      popover: {
        title: "Pausar recepción de fichas",
        description:
          "Cuando necesites salir a almorzar, ir al baño o hacer una pausa, haz clic aquí para pausar la recepción de nuevas fichas.",
        side: "bottom",
      },
    },
    {
      id: "pausa-motivos",
      title: "Menú de motivos",
      element: '[data-tour="fact-popover-pausa"]',
      disableActiveInteraction: bloqueaClic,
      waitForElement: 400,
      onHighlightStarted: handlers.abrirPreviewPausa,
      popover: {
        title: "Motivo de la pausa",
        description:
          "Se desplegará este menú. Aquí seleccionas el motivo de tu ausencia (por ejemplo: Almuerzo, Baño / Pausa o Reunión).",
        side: "right",
      },
    },
    {
      id: "pausa-confirmar",
      title: "Confirmar pausa",
      element: '[data-tour="fact-confirmar-pausa"]',
      disableActiveInteraction: bloqueaClic,
      waitForElement: 200,
      onHighlightStarted: handlers.abrirPreviewPausa,
      onDeselected: handlers.cerrarPreviewPausa,
      popover: {
        title: "Confirmar pausa",
        description:
          "Finalmente presionas 'Confirmar pausa'. Tu puesto pasará a modo Desconectado con cronómetro en vivo y no te llegarán fichas hasta que pulses 'Volver a conectarme'.",
        side: "top",
      },
    },
    {
      id: "llamar-ficha",
      title: "Llamar siguiente ficha",
      element: '[data-tour="fact-llamar-siguiente"]',
      disableActiveInteraction: bloqueaClic,
      popover: {
        title: "Llamar y gestionar fichas",
        description:
          "Presiona 'Llamar siguiente ficha' para traer automáticamente al próximo paciente según prioridad y orden de llegada. Una vez llamado, aquí mismo podrás rellamarlo por pantalla/voz, marcarlo como No presentado o Finalizar su atención.",
        side: "top",
      },
    },
    {
      id: "liberar",
      title: "Liberar ventanilla",
      element: '[data-tour="fact-liberar-ventanilla"]',
      disableActiveInteraction: bloqueaClic,
      popover: {
        title: "Ventanilla bloqueada",
        description:
          "Si por un cierre inesperado de navegador o caída de red quedó un turno atrapado en tu ventanilla, usa este botón para liberarlo y dejar el puesto disponible de nuevo.",
        side: "bottom",
      },
    },
    {
      id: "consulta-cedula",
      title: "Consulta rápida de paciente",
      element: '[data-tour="fact-consulta-paciente"]',
      disableActiveInteraction: bloqueaClic,
      popover: {
        title: "Consultar por cédula",
        description:
          "Ingresa el documento del paciente y presiona 'Consultar' (o Enter) para ver su información y citas del día en un modal.",
        side: "top",
      },
    },
    {
      id: "cola-vivo",
      title: "Cola en vivo",
      element: '[data-tour="fact-cola-vivo"]',
      disableActiveInteraction: bloqueaClic,
      popover: {
        title: "Cola en tiempo real",
        description:
          "Aquí visualizas en tiempo real los pacientes que están esperando en tu sala con las letras asignadas a tu ventanilla, su prioridad y minutos de espera.",
        side: "top",
      },
    },
    {
      id: "letras",
      title: "Letras asignadas",
      element: '[data-tour="fact-letras-asignadas"]',
      disableActiveInteraction: bloqueaClic,
      popover: {
        title: "Servicios que atiendes",
        description:
          "Aquí ves qué letra y EPS atiende tu ventanilla. Si hay varias, usa el botón '...' para ver el listado completo.",
        side: "bottom",
      },
    },
    {
      id: "cambiar-ventanilla",
      title: "Cambiar ventanilla",
      element: '[data-tour="fact-cambiar-ventanilla"]',
      disableActiveInteraction: bloqueaClic,
      popover: {
        title: "Cambiar de módulo",
        description:
          "Si te trasladas a otra ventanilla o módulo en la misma sede, usa este botón para volver a elegir sede, sala y ventanilla sin cerrar sesión.",
        side: "bottom",
      },
    },
  ];
}

function normalizeEstadoTurno(estado: string | undefined): string {
  const n = (estado ?? "").trim().toUpperCase();
  if (n === "LLAMADO") return ESTADO_LLAMADO_FACTURACION;
  if (n === "EN_ATENCION") return ESTADO_EN_ATENCION_FACTURACION;
  if (n === "EN_ESPERA") return "EN_ESPERA_FACTURACION";
  return n;
}

function withEstadoNormalizado(turno: DigiturnoTurno): DigiturnoTurno {
  return { ...turno, estado: normalizeEstadoTurno(turno.estado) };
}

type ToastFacturacionVariant = "success" | "info" | "neutral";

function formatElapsedSeconds(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function formatPausaCronometro(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function elapsedSecondsFromInicio(inicioMs: number): number {
  return Math.max(0, Math.floor((Date.now() - inicioMs) / 1000));
}

type AtencionMonoAnchor = {
  turnoId: number;
  perfMs: number;
  baseElapsed: number;
};

function elapsedAtencionConAnclaMono(
  anchor: AtencionMonoAnchor | null,
  turnoId: number | undefined,
  fallbackInicioMs: number | null,
): number {
  if (anchor && turnoId != null && anchor.turnoId === turnoId) {
    return (
      anchor.baseElapsed +
      Math.max(0, Math.floor((performance.now() - anchor.perfMs) / 1000))
    );
  }
  if (fallbackInicioMs == null) return 0;
  return elapsedSecondsFromInicio(fallbackInicioMs);
}

function baseSegundosAtencionDesdeTurno(
  turno: DigiturnoTurno,
  inicioMs: number | null,
): number {
  if (turno.segundos_en_atencion != null && Number.isFinite(turno.segundos_en_atencion)) {
    return Math.max(0, Math.floor(turno.segundos_en_atencion));
  }
  if (inicioMs == null) return 0;
  return Math.max(0, Math.floor((Date.now() - inicioMs) / 1000));
}

function toastFacturacion(title: string, message: string, variant: ToastFacturacionVariant) {
  const accent =
    variant === "success"
      ? "border-l-emerald-500"
      : variant === "neutral"
        ? "border-l-amber-500"
        : "border-l-sky-500";
  toast.custom(
    (t) => (
      <div
        className={`pointer-events-auto flex w-full max-w-sm items-start justify-between gap-3 rounded-xl border border-gray-100 border-l-4 bg-white p-4 shadow-lg transition-opacity ${accent} ${
          t.visible ? "opacity-100" : "opacity-0"
        }`}
        role="status"
      >
        <div>
          <p className="font-semibold text-slate-900">{title}</p>
          <p className="mt-1 text-sm text-slate-600">{message}</p>
        </div>
        <button
          type="button"
          className="shrink-0 text-lg leading-none text-slate-400 hover:text-slate-600"
          aria-label="Cerrar"
          onClick={() => toast.dismiss(t.id)}
        >
          ×
        </button>
      </div>
    ),
    { duration: 4_000, position: "top-right" },
  );
}

function persistTurnoActivoSession(
  userKey: string,
  turno: DigiturnoTurno | null,
  atencionInicioMs: number | null,
  ventanillaId?: number,
) {
  const key = `${FACTURACION_TURNO_SESSION_PREFIX}${userKey}`;
  if (!turno) {
    sessionStorage.removeItem(key);
    return;
  }
  sessionStorage.setItem(
    key,
    JSON.stringify({ turno: withEstadoNormalizado(turno), atencionInicioMs, ventanillaId }),
  );
}

export default function FacturacionPage() {
  const { token, username, rol, logout, isAuthenticated } = useAuth();
  const [ventanillas, setVentanillas] = useState<DigiturnoVentanilla[]>([]);

  const [isConfigured, setIsConfigured] = useState(false);
  const [cfg, setCfg] = useState<FacturacionStoredConfig | null>(null);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const facturacionTabIdRef = useRef(getOrCreateFacturacionTabId());
  const reattachPuestoRef = useRef<(() => Promise<void>) | null>(null);

  const [draftSedeId, setDraftSedeId] = useState<number | "">("");
  const [draftSalaId, setDraftSalaId] = useState<number | "">("");
  const [draftVentanillaId, setDraftVentanillaId] = useState<number | "">("");
  const [continuing, setContinuing] = useState(false);
  const [validatingSession, setValidatingSession] = useState(true);
  const [mensajeRelevoConfig, setMensajeRelevoConfig] = useState<string | null>(null);
  const [modalMiProduccionAbierto, setModalMiProduccionAbierto] = useState(false);
  const [miProduccionRefreshKey, setMiProduccionRefreshKey] = useState(0);

  const [cola, setCola] = useState<DigiturnoTurno[]>([]);
  const [letrasAsignadas, setLetrasAsignadas] = useState<DigiturnoLetraMini[]>([]);
  const [sinLetrasAsignadas, setSinLetrasAsignadas] = useState(false);
  const colaLenRef = useRef(0);
  const [highlightedTurnoIds, setHighlightedTurnoIds] = useState<Set<number>>(new Set());
  const [turnoActual, setTurnoActual] = useState<DigiturnoTurno | null>(null);
  const [atencionInicioMs, setAtencionInicioMs] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [modalReasignar, setModalReasignar] = useState(false);
  const [modalServiciosAtiende, setModalServiciosAtiende] = useState(false);
  const [destinosReasignacion, setDestinosReasignacion] =
    useState<DigiturnoDestinosReasignacion | null>(null);
  const [salaDestinoId, setSalaDestinoId] = useState<number | "">("");
  const [ventanillaDestinoKey, setVentanillaDestinoKey] = useState<string>("");
  const [cargandoDestinos, setCargandoDestinos] = useState(false);
  const [turnoAtrapadoAlerta, setTurnoAtrapadoAlerta] = useState<string | null>(null);
  const [modoDesconectado, setModoDesconectado] = useState(false);
  const [motivoPausa, setMotivoPausa] = useState<string | null>(null);
  const [pausaInicioMs, setPausaInicioMs] = useState<number | null>(null);
  const [pausaElapsed, setPausaElapsed] = useState(0);
  const [popoverPausaAbierto, setPopoverPausaAbierto] = useState(false);
  const [motivoSeleccion, setMotivoSeleccion] = useState<string>(MOTIVOS_PAUSA_OPCIONES[0].value);
  const [cambiandoConexion, setCambiandoConexion] = useState(false);
  const [cedulaConsulta, setCedulaConsulta] = useState("");
  const [consultandoCedula, setConsultandoCedula] = useState(false);
  const [consultaPaciente, setConsultaPaciente] = useState<PacienteDigiturnoConsulta | null>(null);
  const consultandoCedulaRef = useRef(false);
  const cedulaConsultaRef = useRef("");
  cedulaConsultaRef.current = cedulaConsulta;
  const [guiaPreviewPausa, setGuiaPreviewPausa] = useState(false);
  const guiaTourActivaRef = useRef(false);
  const modoDesconectadoRef = useRef(modoDesconectado);
  modoDesconectadoRef.current = modoDesconectado;

  const [llamadoAutomatico, setLlamadoAutomatico] = useState(false);
  const [tiempoEsperaSegundos, setTiempoEsperaSegundos] = useState(15);
  const [autoCountdown, setAutoCountdown] = useState<number | null>(null);
  const [autoCountdownPausado, setAutoCountdownPausado] = useState(false);
  const autoCountdownPausadoRef = useRef(false);
  const llamadoAutomaticoRef = useRef(llamadoAutomatico);
  const tiempoEsperaRef = useRef(tiempoEsperaSegundos);
  const autoCountdownRef = useRef<number | null>(null);
  const turnoActualRef = useRef(turnoActual);
  const atencionMonoRef = useRef<AtencionMonoAnchor | null>(null);
  const sinLetrasAsignadasRef = useRef(sinLetrasAsignadas);
  const isAutoCallingRef = useRef(false);
  const autoIntervalRef = useRef<number | null>(null);
  const ejecutarLlamadoAutomaticoRef = useRef<(() => Promise<void>) | null>(null);
  const usernameRef = useRef(username);
  usernameRef.current = username;
  const expulsarPorRelevoRef = useRef<
    (opts: { ventanillaNombre: string; usuarioEntrante: string }) => void
  >(() => {});

  llamadoAutomaticoRef.current = llamadoAutomatico;
  tiempoEsperaRef.current = tiempoEsperaSegundos;
  autoCountdownRef.current = autoCountdown;
  turnoActualRef.current = turnoActual;
  sinLetrasAsignadasRef.current = sinLetrasAsignadas;

  const clearAutoTimer = useCallback(() => {
    if (autoIntervalRef.current != null) {
      window.clearInterval(autoIntervalRef.current);
      autoIntervalRef.current = null;
    }
    setAutoCountdown(null);
    setAutoCountdownPausado(false);
    autoCountdownPausadoRef.current = false;
    autoCountdownRef.current = null;
  }, []);

  useEffect(() => {
    autoCountdownPausadoRef.current = autoCountdownPausado;
  }, [autoCountdownPausado]);

  const tieneTurnoActivo = turnoActual !== null;
  const bloquearNuevasFichas = modoDesconectado && !turnoActual;

  const moduloTituloCola = esRolAutorizaciones(rol) ? "Autorizaciones" : "Facturación";
  const colaNotifItems = useMemo(
    () => cola.map((t) => ({ id: t.id, codigo_ficha: t.codigo_ficha })),
    [cola],
  );
  const { desktopPermission, requestDesktopPermission } = useTabQueueNotifications({
    enabled: isConfigured,
    moduleLabel: moduloTituloCola,
    colaCount: isConfigured ? cola.length : 0,
    colaItems: isConfigured ? colaNotifItems : [],
  });

  const limpiarGuiaFacturacionUi = useCallback(() => {
    guiaTourActivaRef.current = false;
    setGuiaPreviewPausa(false);
  }, []);

  const facturacionGuideSteps = useMemo(
    () =>
      buildFacturacionGuideSteps({
        abrirPreviewPausa: () => setGuiaPreviewPausa(true),
        cerrarPreviewPausa: () => setGuiaPreviewPausa(false),
      }),
    [],
  );

  const resolverInicioAtencionMs = (turno: DigiturnoTurno): number | null => {
    if (normalizeEstadoTurno(turno.estado) !== ESTADO_EN_ATENCION_FACTURACION) return null;
    if (turno.fecha_inicio_fact) {
      return parseDigiturnoTimestamp(turno.fecha_inicio_fact).getTime();
    }
    return Date.now();
  };

  const aplicarTurnoActivo = useCallback(
    (turno: DigiturnoTurno, opts?: { forzarAnclaMono?: boolean }) => {
      const turnoNorm = withEstadoNormalizado(turno);
      const inicio = resolverInicioAtencionMs(turnoNorm);
      const enAtencion =
        normalizeEstadoTurno(turnoNorm.estado) === ESTADO_EN_ATENCION_FACTURACION;
      const prevMono = atencionMonoRef.current;
      if (enAtencion && inicio != null) {
        const base = baseSegundosAtencionDesdeTurno(turnoNorm, inicio);
        if (opts?.forzarAnclaMono || prevMono?.turnoId !== turnoNorm.id) {
          atencionMonoRef.current = {
            turnoId: turnoNorm.id,
            perfMs: performance.now(),
            baseElapsed: base,
          };
        }
      } else {
        atencionMonoRef.current = null;
      }
      turnoActualRef.current = turnoNorm;
      setTurnoActual(turnoNorm);
      setAtencionInicioMs(inicio);
      if (username) {
        persistTurnoActivoSession(username, turnoNorm, inicio, cfg?.ventanillaId);
      }
      setTurnoAtrapadoAlerta(null);
    },
    [username, cfg?.ventanillaId],
  );

  const extraerTurnoDesde409 = (err: ApiHttpError): DigiturnoTurno | null => {
    const body = err.payload as { detail?: { turno_activo?: DigiturnoTurno; message?: string } };
    const turno = body?.detail?.turno_activo;
    return turno && typeof turno === "object" && "id" in turno ? turno : null;
  };

  const manejarConflictoTurno = (e: unknown): boolean => {
    if (!(e instanceof ApiHttpError) || e.status !== 409) return false;
    const body = e.payload as { detail?: { turno_activo?: DigiturnoTurno; message?: string } };
    const turno = extraerTurnoDesde409(e);
    if (turno) aplicarTurnoActivo(turno);
    setTurnoAtrapadoAlerta(turno?.codigo_ficha ?? null);
    toast.error(body?.detail?.message ?? e.message);
    return true;
  };

  const hidratarTurnoActivo = useCallback(async () => {
    if (!token || !cfg?.ventanillaId) return;
    try {
      const turno = await api.digiturno.getTurnoActivoVentanilla(token, cfg.ventanillaId);
      if (turno) {
        aplicarTurnoActivo(turno);
        return;
      }
      setTurnoActual(null);
      setAtencionInicioMs(null);
      if (username) persistTurnoActivoSession(username, null, null);
    } catch {
      /* hidratación opcional */
    }
  }, [token, cfg?.ventanillaId, username, aplicarTurnoActivo]);

  const { sedes, salas, onSedeChange } = useSedeSalaCatalog(
    token,
    draftSedeId,
    setDraftSedeId,
    setDraftSalaId,
    () => {
      setDraftVentanillaId("");
      setVentanillas([]);
    },
    { preselectDefaults: false },
  );

  const fetchVentanillasForSala = useCallback(
    async (salaId: number) => {
      if (!token) return;
      const rows = await api.digiturno.listVentanillas(token, { salaId, soloActivas: true });
      setVentanillas(rows);
    },
    [token],
  );

  useEffect(() => {
    if (draftSalaId === "") {
      setVentanillas([]);
      return;
    }
    void fetchVentanillasForSala(Number(draftSalaId));
  }, [draftSalaId, fetchVentanillasForSala]);

  useEffect(() => {
    if (!isConfigured || !cfg?.salaId || !token) return;
    void fetchVentanillasForSala(cfg.salaId);
  }, [isConfigured, cfg?.salaId, token, fetchVentanillasForSala]);

  useEffect(() => {
    if (!token || !username) {
      setValidatingSession(false);
      return;
    }
    const draft = loadFacturacionDraft();
    if (draft?.sedeId && draft?.salaId) {
      setDraftSedeId(draft.sedeId);
      setDraftSalaId(draft.salaId);
    }

    const stored = loadFacturacionConfig();
    if (!stored || stored.username !== username) {
      setValidatingSession(false);
      return;
    }

    void (async () => {
      try {
        const rows = await api.digiturno.listVentanillas(token, {
          salaId: stored.salaId,
          soloActivas: true,
        });
        const vent = rows.find((v) => v.id === stored.ventanillaId);
        if (!vent) {
          clearFacturacionConfig();
          return;
        }
        const ocupadaPorOtro =
          (vent.ocupada || Boolean(vent.usuario_actual_username?.trim())) &&
          vent.usuario_actual_username &&
          vent.usuario_actual_username !== username;
        if (ocupadaPorOtro) {
          clearFacturacionConfig();
          return;
        }
        await api.digiturno.reattachFacturacion(token, {
          ventanillaId: stored.ventanillaId,
          sedeId: stored.sedeId,
          salaId: stored.salaId,
          tabId: facturacionTabIdRef.current,
        });
        setCfg(stored);
        setIsConfigured(true);
        setDraftSedeId(stored.sedeId);
        setDraftSalaId(stored.salaId);
      } catch {
        clearFacturacionConfig();
      } finally {
        setValidatingSession(false);
      }
    })();
  }, [token, username]);


  useEffect(() => {
    colaLenRef.current = cola.length;
  }, [cola]);

  const intentarIniciarCuentaRegresivaAuto = useCallback(
    (colaPendiente: number) => {
      if (colaPendiente < 1) return;
      if (!llamadoAutomaticoRef.current || modoDesconectadoRef.current) return;
      if (turnoActualRef.current) return;
      if (sinLetrasAsignadasRef.current) return;
      if (isAutoCallingRef.current) return;
      if (autoCountdownRef.current !== null || autoIntervalRef.current !== null) return;

      let remaining = tiempoEsperaRef.current;
      setAutoCountdown(remaining);
      autoCountdownRef.current = remaining;
      autoIntervalRef.current = window.setInterval(() => {
        if (autoCountdownPausadoRef.current) return;
        remaining -= 1;
        if (remaining <= 0) {
          clearAutoTimer();
          void ejecutarLlamadoAutomaticoRef.current?.();
        } else {
          autoCountdownRef.current = remaining;
          setAutoCountdown(remaining);
        }
      }, 1_000);
    },
    [clearAutoTimer],
  );

  const reloadCola = useCallback(
    async (event?: DigiturnoColaWsEvent) => {
      if (!token || !cfg) return 0;
      const prevLen = colaLenRef.current;
      const res = await api.digiturno.getCola(token, cfg.sedeId, cfg.salaId, cfg.ventanillaId);
      const visible = filtrarColaParaVentanilla(res.turnos, cfg.ventanillaId);
      const turnosOrdenados = ordenarColaFacturacion(visible);
      setCola(turnosOrdenados);
      colaLenRef.current = turnosOrdenados.length;
      if (turnosOrdenados.length === 0) {
        clearAutoTimer();
      }
      setLetrasAsignadas(res.letras_asignadas);
      setSinLetrasAsignadas(res.sin_letras_asignadas);

      if (prevLen === 0 && turnosOrdenados.length >= 1 && event && !modoDesconectadoRef.current) {
        const match = event.codigo_ficha
          ? turnosOrdenados.find((r) => r.codigo_ficha === event.codigo_ficha)
          : turnosOrdenados[0];
        if (match) {
          setHighlightedTurnoIds(new Set([match.id]));
          window.setTimeout(() => setHighlightedTurnoIds(new Set()), 2_000);
        }
      }

      if (!res.sin_letras_asignadas) {
        intentarIniciarCuentaRegresivaAuto(turnosOrdenados.length);
      }
      return turnosOrdenados.length;
    },
    [token, cfg, intentarIniciarCuentaRegresivaAuto, clearAutoTimer],
  );

  const ejecutarLlamadoAutomatico = useCallback(async () => {
    const activeCfg = cfgRef.current;
    if (!token || !activeCfg?.ventanillaId) return;
    if (isAutoCallingRef.current) return;
    if (!llamadoAutomaticoRef.current || modoDesconectadoRef.current) return;
    if (turnoActualRef.current) return;
    if (sinLetrasAsignadasRef.current) return;

    isAutoCallingRef.current = true;
    clearAutoTimer();
    try {
      const turno = await api.digiturno.llamarSiguiente(token, activeCfg.ventanillaId);
      aplicarTurnoActivo(turno);
      await reloadCola();
    } catch (e) {
      if (e instanceof ApiHttpError && e.status === 409) {
        toast.error(e.message);
        return;
      }
      if (!manejarConflictoTurno(e)) {
        toast.error(e instanceof Error ? e.message : "Sin fichas en espera");
      }
    } finally {
      isAutoCallingRef.current = false;
    }
  }, [token, aplicarTurnoActivo, clearAutoTimer, reloadCola, manejarConflictoTurno]);

  useEffect(() => {
    ejecutarLlamadoAutomaticoRef.current = ejecutarLlamadoAutomatico;
  }, [ejecutarLlamadoAutomatico]);

  const trasCierreFichaYCola = useCallback(
    async (colaPendiente: number) => {
      await hidratarTurnoActivo();
      if (!turnoActualRef.current) {
        intentarIniciarCuentaRegresivaAuto(colaPendiente);
      }
    },
    [hidratarTurnoActivo, intentarIniciarCuentaRegresivaAuto],
  );

  useEffect(() => {
    if (!isConfigured) return;
    void reloadCola();
  }, [isConfigured, reloadCola]);

  const colaWsSalaId =
    cfg?.salaId ?? (draftSalaId !== "" ? Number(draftSalaId) : null);

  useEffect(() => {
    if (!token || colaWsSalaId == null) return;
    const resyncVentanillas = () => {
      void fetchVentanillasForSala(colaWsSalaId);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") resyncVentanillas();
    };
    window.addEventListener("focus", resyncVentanillas);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", resyncVentanillas);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [token, colaWsSalaId, fetchVentanillasForSala]);

  const sincronizarEstadoConexion = useCallback(async () => {
    if (!token || !cfg?.ventanillaId) return;
    try {
      const st = await api.digiturno.getEstadoConexionFacturacion(token, cfg.ventanillaId);
      setModoDesconectado(st.desconectado);
      setMotivoPausa(st.motivo);
      if (st.llamado_automatico != null) setLlamadoAutomatico(Boolean(st.llamado_automatico));
      if (st.tiempo_espera_segundos != null) setTiempoEsperaSegundos(st.tiempo_espera_segundos);
      if (st.desconectado && st.hora_inicio) {
        setPausaInicioMs(parseDigiturnoTimestamp(st.hora_inicio).getTime());
      } else {
        setPausaInicioMs(null);
        setPausaElapsed(0);
      }
    } catch {
      /* estado opcional */
    }
  }, [token, cfg?.ventanillaId]);

  const { status: colaWsStatus } = useDigiturnoColaWs(
    colaWsSalaId,
    token,
    (event) => {
      if (event.type === "ventanillas_actualizadas") {
        const salaObjetivo = event.sala_id ?? colaWsSalaId;
        if (salaObjetivo != null) void fetchVentanillasForSala(Number(salaObjetivo));
        return;
      }

      if (!isConfigured) return;

      const active = cfgRef.current;
      if (
        event.sede_id != null &&
        active?.sedeId != null &&
        Number(event.sede_id) !== Number(active.sedeId)
      ) {
        return;
      }
      if (
        event.sala_id != null &&
        active?.salaId != null &&
        Number(event.sala_id) !== Number(active.salaId)
      ) {
        return;
      }
      if (event.type === "ventanilla_config_actualizada") {
        if (
          event.ventanilla_id != null &&
          active?.ventanillaId != null &&
          Number(event.ventanilla_id) === Number(active.ventanillaId)
        ) {
          setLlamadoAutomatico(Boolean(event.llamado_automatico));
          setTiempoEsperaSegundos(event.tiempo_espera_segundos ?? 15);
          if (!event.llamado_automatico) clearAutoTimer();
        }
        return;
      }
      if (event.type === "ventanilla_relevada") {
        const miVentanilla =
          active?.ventanillaId != null &&
          event.ventanilla_id != null &&
          Number(event.ventanilla_id) === Number(active.ventanillaId);
        const entrante = (event.usuario_entrante_username ?? "").trim();
        const soyYo = entrante !== "" && entrante === (usernameRef.current ?? "");
        if (miVentanilla && !soyYo) {
          const ventNombre =
            event.ventanilla_nombre?.trim() ||
            (event.ventanilla_numero
              ? formatVentanillaLabel(event.ventanilla_numero)
              : `Ventanilla ${event.ventanilla_id}`);
          const entranteLabel =
            event.usuario_entrante_nombre?.trim() || entrante || "otro usuario";
          expulsarPorRelevoRef.current({
            ventanillaNombre: ventNombre,
            usuarioEntrante: entranteLabel,
          });
        }
        return;
      }
      if (modoDesconectadoRef.current) return;
      void reloadCola(event);
    },
    Boolean(token && colaWsSalaId),
    {
      onOpen: () => {
        void reattachPuestoRef.current?.();
        void sincronizarEstadoConexion();
      },
      presencePayload: () => {
        const active = cfgRef.current;
        if (!active?.ventanillaId) return { tab_id: facturacionTabIdRef.current };
        return {
          tab_id: facturacionTabIdRef.current,
          ventanilla_id: active.ventanillaId,
          sede_id: active.sedeId,
          sala_id: active.salaId,
        };
      },
    },
  );

  useEffect(() => {
    if (!token || !isConfigured) return;
    const tabId = facturacionTabIdRef.current;
    const onPageHide = () => {
      void api.digiturno.notifyFacturacionPagehide(token, tabId);
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [token, isConfigured]);

  useEffect(() => {
    if (!isConfigured || !cfg?.ventanillaId) return;
    void sincronizarEstadoConexion();
  }, [isConfigured, cfg?.ventanillaId, sincronizarEstadoConexion]);

  useEffect(() => {
    if (!cfg?.ventanillaId) return;
    const v = ventanillas.find((x) => x.id === cfg.ventanillaId);
    if (!v) return;
    if (v.llamado_automatico != null) setLlamadoAutomatico(Boolean(v.llamado_automatico));
    if (v.tiempo_espera_segundos != null) setTiempoEsperaSegundos(v.tiempo_espera_segundos);
  }, [ventanillas, cfg?.ventanillaId]);

  useEffect(() => {
    if (modoDesconectado) clearAutoTimer();
  }, [modoDesconectado, clearAutoTimer]);

  useEffect(() => {
    return () => clearAutoTimer();
  }, [clearAutoTimer, cfg?.ventanillaId]);

  useEffect(() => {
    if (!modoDesconectado || pausaInicioMs == null) {
      setPausaElapsed(0);
      return;
    }
    const tick = () => setPausaElapsed(elapsedSecondsFromInicio(pausaInicioMs));
    tick();
    const id = window.setInterval(tick, 1_000);
    return () => window.clearInterval(id);
  }, [modoDesconectado, pausaInicioMs]);

  const confirmarPausa = async () => {
    if (guiaTourActivaRef.current) return;
    if (!token || !cfg) return;
    setCambiandoConexion(true);
    try {
      clearAutoTimer();
      const st = await api.digiturno.setEstadoConexionFacturacion(token, {
        ventanillaId: cfg.ventanillaId,
        sedeId: cfg.sedeId,
        salaId: cfg.salaId,
        desconectado: true,
        motivo: motivoSeleccion,
      });
      setModoDesconectado(st.desconectado);
      setMotivoPausa(st.motivo);
      if (st.hora_inicio) setPausaInicioMs(parseDigiturnoTimestamp(st.hora_inicio).getTime());
      setPopoverPausaAbierto(false);
      setCola([]);
      toastFacturacion("Modo desconectado", "No recibirás nuevas fichas hasta volver a conectarte.", "neutral");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo activar la pausa");
    } finally {
      setCambiandoConexion(false);
    }
  };

  const volverAConectar = async () => {
    if (!token || !cfg) return;
    setCambiandoConexion(true);
    try {
      await api.digiturno.setEstadoConexionFacturacion(token, {
        ventanillaId: cfg.ventanillaId,
        sedeId: cfg.sedeId,
        salaId: cfg.salaId,
        desconectado: false,
      });
      setModoDesconectado(false);
      setMotivoPausa(null);
      setPausaInicioMs(null);
      setPausaElapsed(0);
      await reloadCola();
      toastFacturacion("En línea", "Vuelves a recibir fichas en esta ventanilla.", "success");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo reconectar");
    } finally {
      setCambiandoConexion(false);
    }
  };

  useEffect(() => {
    if (!isConfigured || !cfg?.ventanillaId) return;
    void hidratarTurnoActivo();
  }, [isConfigured, cfg?.ventanillaId, hidratarTurnoActivo]);

  useEffect(() => {
    if (
      normalizeEstadoTurno(turnoActual?.estado) !== ESTADO_EN_ATENCION_FACTURACION ||
      atencionInicioMs == null
    ) {
      setElapsedSeconds(0);
      return;
    }
    const tick = () =>
      setElapsedSeconds(
        elapsedAtencionConAnclaMono(atencionMonoRef.current, turnoActual?.id, atencionInicioMs),
      );
    tick();
    const id = window.setInterval(tick, 1_000);
    return () => window.clearInterval(id);
  }, [turnoActual?.estado, turnoActual?.id, atencionInicioMs]);

  const cerrarModalConsultaPaciente = useCallback(() => {
    setConsultaPaciente(null);
    setCedulaConsulta("");
  }, []);

  const limpiarConsultaPaciente = useCallback(() => {
    setCedulaConsulta("");
    setConsultaPaciente(null);
  }, []);

  const consultarPacientePorCedula = useCallback(
    async (cedulaRaw?: string) => {
      const c = (cedulaRaw ?? cedulaConsultaRef.current).trim();
      if (!c || !token || consultandoCedulaRef.current) return;
      consultandoCedulaRef.current = true;
      setConsultandoCedula(true);
      setConsultaPaciente(null);
      try {
        const data = await api.digiturno.consultarPaciente(token, c);
        if (data.encontrado) {
          setConsultaPaciente(data);
        } else {
          setConsultaPaciente(null);
          toast("Sin cita registrada en CNCIT para esta cédula.", {
            icon: "ℹ️",
            style: { background: "#f8fafc", color: "#475569" },
          });
        }
      } catch (e) {
        setConsultaPaciente(null);
        toast.error(e instanceof Error ? e.message : "No se pudo consultar el paciente");
      } finally {
        consultandoCedulaRef.current = false;
        setConsultandoCedula(false);
      }
    },
    [token],
  );

  const clearTurnoActivo = useCallback(() => {
    atencionMonoRef.current = null;
    turnoActualRef.current = null;
    setTurnoActual(null);
    setAtencionInicioMs(null);
    setElapsedSeconds(0);
    limpiarConsultaPaciente();
    if (username) persistTurnoActivoSession(username, null, null);
  }, [username, limpiarConsultaPaciente]);

  const expulsarPorConflictoVentanilla = useCallback(async (mensaje: string) => {
    toast.error(mensaje);
    clearFacturacionConfig();
    clearTurnoActivo();
    setCfg(null);
    setIsConfigured(false);
    setDraftVentanillaId("");
  }, [clearTurnoActivo]);

  const reattachPuestoActivo = useCallback(async () => {
    const active = cfgRef.current;
    if (!token || !active?.ventanillaId) return;
    try {
      await api.digiturno.reattachFacturacion(token, {
        ventanillaId: active.ventanillaId,
        sedeId: active.sedeId,
        salaId: active.salaId,
        tabId: facturacionTabIdRef.current,
      });
    } catch (e) {
      if (e instanceof ApiHttpError && e.status === 409) {
        await expulsarPorConflictoVentanilla(
          "Tu ventanilla ya la ocupa otro operador. Vuelve a Configuración de Puesto.",
        );
      }
    }
  }, [token, expulsarPorConflictoVentanilla]);

  reattachPuestoRef.current = reattachPuestoActivo;

  const expulsarPorRelevo = useCallback(
    (opts: { ventanillaNombre: string; usuarioEntrante: string }) => {
      const active = cfgRef.current;
      clearAutoTimer();
      clearTurnoActivo();
      clearFacturacionConfig();
      setModoDesconectado(false);
      setMotivoPausa(null);
      setPausaInicioMs(null);
      setPausaElapsed(0);
      setPopoverPausaAbierto(false);
      setTurnoAtrapadoAlerta(null);
      setCola([]);
      setCfg(null);
      setIsConfigured(false);
      if (active) {
        saveFacturacionDraft({
          sedeId: active.sedeId,
          salaId: active.salaId,
          sedeNombre: active.sedeNombre,
          salaNombre: active.salaNombre,
        });
        setDraftSedeId(active.sedeId);
        setDraftSalaId(active.salaId);
        void fetchVentanillasForSala(active.salaId);
      }
      setDraftVentanillaId("");
      const msg = `Tu sesión en ${opts.ventanillaNombre} fue cerrada porque ${opts.usuarioEntrante} ingresó a esta ventanilla.`;
      setMensajeRelevoConfig(msg);
      toastFacturacion("Ventanilla relevada", msg, "info");
    },
    [clearAutoTimer, clearTurnoActivo, fetchVentanillasForSala],
  );

  useEffect(() => {
    expulsarPorRelevoRef.current = expulsarPorRelevo;
  }, [expulsarPorRelevo]);

  const verificarSigueEnSuVentanilla = useCallback(async () => {
    if (!token || !cfg?.ventanillaId || !username || !isConfigured) return;
    try {
      const rows = await api.digiturno.listVentanillas(token, {
        salaId: cfg.salaId,
        soloActivas: true,
      });
      const vent = rows.find((v) => v.id === cfg.ventanillaId);
      if (!vent?.usuario_actual_username?.trim()) return;
      if (vent.usuario_actual_username === username) return;
      expulsarPorRelevo({
        ventanillaNombre: formatVentanillaLabel(vent.numero),
        usuarioEntrante: vent.usuario_actual_username,
      });
    } catch {
      /* respaldo opcional */
    }
  }, [token, cfg, username, isConfigured, expulsarPorRelevo]);

  useEffect(() => {
    if (!isConfigured || !cfg?.ventanillaId) return;
    const id = window.setInterval(() => {
      void verificarSigueEnSuVentanilla();
    }, 25_000);
    return () => window.clearInterval(id);
  }, [isConfigured, cfg?.ventanillaId, verificarSigueEnSuVentanilla]);

  const handleLiberarAtrapado = useCallback(async () => {
    if (!token || !cfg?.ventanillaId) return;
    if (
      !window.confirm(
        "¿Liberar el turno atrapado y enviarlo a espera de médico? La ventanilla quedará disponible.",
      )
    ) {
      return;
    }
    try {
      const res = await api.digiturno.liberarTurnoAtrapado(
        token,
        cfg.ventanillaId,
        turnoActual?.id,
      );
      clearTurnoActivo();
      setTurnoAtrapadoAlerta(null);
      await reloadCola();
      toastFacturacion("Turno liberado", res.mensaje, "success");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo liberar el turno");
    }
  }, [cfg?.ventanillaId, token, turnoActual?.id, clearTurnoActivo, reloadCola]);

  if (!isAuthenticated || !token) return <Navigate to="/login" replace />;
  if (validatingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50/60">
        <AdminLoader mensaje="Validando puesto de facturación…" subtitulo="" />
      </div>
    );
  }

  const liberarVentanillaActual = async () => {
    if (cfg && modoDesconectado) {
      try {
        await api.digiturno.setEstadoConexionFacturacion(token, {
          ventanillaId: cfg.ventanillaId,
          sedeId: cfg.sedeId,
          salaId: cfg.salaId,
          desconectado: false,
        });
      } catch {
        /* cierre automático vía desconectar */
      }
    }
    try {
      await api.digiturno.desconectarFacturacion(token);
    } catch {
      if (cfg?.ventanillaId) {
        try {
          await api.digiturno.liberarVentanilla(token, cfg.ventanillaId);
        } catch {
          /* intentar continuar aunque falle liberación */
        }
      }
    }
  };

  const handleLogout = async () => {
    try {
      await liberarVentanillaActual();
    } finally {
      clearTurnoActivo();
      clearFacturacionSessionStorage(username);
      setDraftSedeId("");
      setDraftSalaId("");
      setDraftVentanillaId("");
      setVentanillas([]);
      setCfg(null);
      setIsConfigured(false);
      logout();
    }
  };

  const handleCambiarVentanilla = async () => {
    await liberarVentanillaActual();
    clearFacturacionConfig();
    if (cfg) {
      saveFacturacionDraft({
        sedeId: cfg.sedeId,
        salaId: cfg.salaId,
        sedeNombre: cfg.sedeNombre,
        salaNombre: cfg.salaNombre,
      });
      setDraftSedeId(cfg.sedeId);
      setDraftSalaId(cfg.salaId);
    }
    setDraftVentanillaId("");
    setCfg(null);
    clearTurnoActivo();
    setIsConfigured(false);
    if (cfg?.salaId) void fetchVentanillasForSala(cfg.salaId);
  };

  const onSalaChange = (salaId: number) => {
    setDraftSalaId(salaId);
    setDraftVentanillaId("");
  };

  const continuarFacturacion = async () => {
    if (draftSedeId === "" || draftSalaId === "" || draftVentanillaId === "") return;
    const sede = sedes.find((s) => s.id === draftSedeId);
    const sala = salas.find((s) => s.id === draftSalaId);
    const vent = ventanillas.find((v) => v.id === draftVentanillaId);
    if (!sede || !sala || !vent) return;

    setContinuing(true);
    try {
      await api.digiturno.ocuparVentanilla(token, vent.id);
      const next: FacturacionStoredConfig = {
        sedeId: sede.id,
        salaId: sala.id,
        sedeNombre: sede.nombre,
        salaNombre: sala.nombre,
        ventanillaId: vent.id,
        ventanillaNumero: vent.numero,
        configured: true,
        username: username ?? "",
      };
      saveFacturacionConfig(next);
      setCfg(next);
      setIsConfigured(true);
      toast.success(`Ventanilla ${vent.numero} asignada`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo ocupar la ventanilla");
      await fetchVentanillasForSala(sala.id);
    } finally {
      setContinuing(false);
    }
  };

  const llamarSiguiente = async () => {
    if (!cfg?.ventanillaId) return;
    clearAutoTimer();
    try {
      const turno = await api.digiturno.llamarSiguiente(token, cfg.ventanillaId);
      aplicarTurnoActivo(turno);
      await reloadCola();
    } catch (e) {
      if (e instanceof ApiHttpError && e.status === 409) {
        toast.error(e.message);
        return;
      }
      if (!manejarConflictoTurno(e)) {
        toast.error(e instanceof Error ? e.message : "Sin fichas en espera");
      }
    }
  };

  const handleReLlamarTv = async () => {
    if (!turnoActual || !cfg?.ventanillaId) return;
    try {
      const turno = await api.digiturno.rellamarTurnoEnTv(token, turnoActual.id, cfg.ventanillaId);
      aplicarTurnoActivo(turno);
      await reloadCola();
      toastFacturacion(
        "Re-llamado en TV",
        `Ficha ${turno.codigo_ficha} anunciada nuevamente en pantalla TV.`,
        "info",
      );
    } catch (e) {
      if (!manejarConflictoTurno(e)) {
        toast.error(e instanceof Error ? e.message : "Error");
      }
      await hidratarTurnoActivo();
    }
  };

  const handleIniciarAtencion = async () => {
    if (!turnoActual) return;
    try {
      const turno = await api.digiturno.iniciarAtencion(token, turnoActual.id);
      const inicioMs = turno.fecha_inicio_fact
        ? parseDigiturnoTimestamp(turno.fecha_inicio_fact).getTime()
        : Date.now();
      aplicarTurnoActivo(turno, { forzarAnclaMono: true });
      if (username) persistTurnoActivoSession(username, turno, inicioMs, cfg?.ventanillaId);
      await reloadCola();
      toastFacturacion(
        "Atención iniciada",
        `Ficha ${turno.codigo_ficha} en atención · El tiempo está corriendo.`,
        "success",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
      await hidratarTurnoActivo();
    }
  };

  const handleFinalizarFacturacion = async () => {
    if (!turnoActual) return;
    const codigo = turnoActual.codigo_ficha;
    const duracion = formatElapsedSeconds(elapsedSeconds);
    try {
      await api.digiturno.finalizarFacturacion(token, turnoActual.id);
      clearTurnoActivo();
      const pendientes = await reloadCola();
      await trasCierreFichaYCola(pendientes);
      if (rol === "AUTORIZACIONES") {
        setMiProduccionRefreshKey((k) => k + 1);
      }
      toastFacturacion(
        rol === "AUTORIZACIONES" ? "Autorización finalizada" : "Facturación finalizada",
        rol === "AUTORIZACIONES"
          ? `Ficha ${codigo} · Ciclo cerrado en Autorizaciones · Duración: ${duracion}`
          : `Ficha ${codigo} enviada a consulta médica · Duración: ${duracion}`,
        "success",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
      await hidratarTurnoActivo();
    }
  };

  const handleNoPresentado = async () => {
    if (!turnoActual) return;
    const codigo = turnoActual.codigo_ficha;
    try {
      await api.digiturno.noPresentado(token, turnoActual.id);
      clearTurnoActivo();
      const pendientes = await reloadCola();
      await trasCierreFichaYCola(pendientes);
      toastFacturacion(
        "No presentado",
        `Ficha ${codigo} marcada como No presentado.`,
        "neutral",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
      await hidratarTurnoActivo();
    }
  };

  const abrirModalReasignar = () => {
    if (!cfg?.sedeId) return;
    setSalaDestinoId(cfg.salaId);
    setVentanillaDestinoKey("");
    setModalReasignar(true);
    setCargandoDestinos(true);
    void api.digiturno
      .destinosReasignacion(token, cfg.sedeId)
      .then((data) => {
        setDestinosReasignacion(data);
      })
      .catch((e) => {
        toast.error(e instanceof Error ? e.message : "No se pudieron cargar destinos");
        setModalReasignar(false);
      })
      .finally(() => setCargandoDestinos(false));
  };

  const salaDestinoSeleccionada = destinosReasignacion?.salas.find(
    (s) => s.sala_id === (salaDestinoId === "" ? -1 : salaDestinoId),
  );

  const ventanillasDestinoFiltradas = (salaDestinoSeleccionada?.ventanillas ?? []).filter(
    (v) =>
      !(salaDestinoId === cfg?.salaId && v.id === cfg?.ventanillaId),
  );

  const submitReasignarDestino = async (e: FormEvent) => {
    e.preventDefault();
    if (!turnoActual || !cfg || salaDestinoId === "") return;
    const codigo = turnoActual.codigo_ficha;
    const ventanillaId =
      ventanillaDestinoKey === "" || ventanillaDestinoKey === "cola"
        ? null
        : Number(ventanillaDestinoKey);
    const salaNombre =
      salaDestinoSeleccionada?.sala_nombre ?? `sala ${salaDestinoId}`;
    const ventLabel =
      ventanillaId != null
        ? `ventanilla ${ventanillasDestinoFiltradas.find((v) => v.id === ventanillaId)?.numero ?? ventanillaId}`
        : "cola general del piso";
    try {
      await api.digiturno.reasignarTurno(token, turnoActual.id, {
        sala_destino_id: Number(salaDestinoId),
        ventanilla_destino_id: ventanillaId,
      });
      clearTurnoActivo();
      const pendientes = await reloadCola();
      await trasCierreFichaYCola(pendientes);
      setModalReasignar(false);
      toastFacturacion(
        "Turno reasignado",
        `Ficha ${codigo} reasignada a ${salaNombre} · ${ventLabel}.`,
        "info",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    }
  };

  const ventanillaDisponible = (v: DigiturnoVentanilla) =>
    !v.usuario_actual_username || v.usuario_actual_username === username;

  const draftVentanillaSeleccionada =
    draftVentanillaId !== ""
      ? ventanillas.find((v) => v.id === draftVentanillaId)
      : undefined;
  const draftOcupadaPorOtro = Boolean(
    draftVentanillaSeleccionada?.usuario_actual_username?.trim() &&
      draftVentanillaSeleccionada.usuario_actual_username !== username,
  );

  const badgeModuloOperativo = (
    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
      Módulo operativo · Rol: {etiquetaModuloOperativo(rol)}
    </span>
  );

  const botonMiProduccion =
    esRolAutorizaciones(rol) ? (
      <button
        type="button"
        onClick={() => setModalMiProduccionAbierto(true)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100"
      >
        <BarChart3 className="h-4 w-4 shrink-0" aria-hidden />
        Mi Producción
      </button>
    ) : null;

  const modalMiProduccion = (
    <MiProduccionAutorizacionesModal
      open={modalMiProduccionAbierto}
      onClose={() => setModalMiProduccionAbierto(false)}
      token={token}
      username={username}
      refreshKey={miProduccionRefreshKey}
    />
  );

  if (!isConfigured) {
    const canContinue =
      draftSedeId !== "" && draftSalaId !== "" && draftVentanillaId !== "" && !continuing;

    return (
      <div className="flex min-h-screen flex-col bg-slate-50">
        <header className="border-b border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
            <BrandLogo className="h-9 w-auto" />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {badgeModuloOperativo}
              {username && <span className="text-slate-600">{username}</span>}
              {botonMiProduccion}
              {rol === "ADMIN" && (
                <Link to="/admin" className="rounded-xl border border-gray-200 px-3 py-2 text-rose-600 hover:bg-rose-50">
                  ← Volver a Admin
                </Link>
              )}
              <button type="button" onClick={() => void handleLogout()} className="rounded-xl border border-gray-200 px-3 py-2 hover:bg-slate-50">
                Cerrar sesión
              </button>
            </div>
          </div>
        </header>
        {modalMiProduccion}

        <div className="flex flex-1 flex-col items-center justify-center px-4 py-8">
          <div className="my-auto w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
            <h1 className="text-xl font-semibold text-slate-900">Configuración de Puesto · Facturación</h1>
            <p className="mt-2 text-sm text-slate-500">
              Selecciona la sede, el piso y la ventanilla desde donde vas a atender.
            </p>

            {mensajeRelevoConfig && (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900"
              >
                {mensajeRelevoConfig}
              </p>
            )}

            <label className="mt-6 block text-sm font-medium text-slate-700">
              1. Sede
              <CustomSelect
                className="mt-1"
                value={draftSedeId}
                placeholder="Selecciona una sede…"
                options={[
                  ...(sedes.length !== 1 ? [{ value: "", label: "Selecciona una sede…" }] : []),
                  ...sedes.map((s) => ({ value: s.id, label: s.nombre })),
                ]}
                onChange={(v) => {
                  if (v === "") {
                    setDraftSedeId("");
                    setDraftSalaId("");
                    setDraftVentanillaId("");
                    setVentanillas([]);
                  } else {
                    onSedeChange(Number(v));
                  }
                }}
              />
            </label>

            <label className="mt-4 block text-sm font-medium text-slate-700">
              2. Piso / Sala
              <CustomSelect
                className="mt-1"
                value={draftSalaId}
                disabled={draftSedeId === ""}
                placeholder="Selecciona piso o sala…"
                options={[
                  { value: "", label: "Selecciona piso o sala…" },
                  ...salas.map((s) => ({ value: s.id, label: s.nombre })),
                ]}
                onChange={(v) => {
                  if (v === "") {
                    setDraftSalaId("");
                    setDraftVentanillaId("");
                  } else {
                    onSalaChange(Number(v));
                  }
                }}
              />
            </label>

            {draftSalaId !== "" && (
              <div className="mt-4">
                <p className="text-sm font-medium text-slate-700">3. Ventanilla</p>
                {ventanillas.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    No hay ventanillas activas configuradas en este piso.
                  </p>
                ) : (
                  <PuestoSeleccionGrid
                    selectedId={draftVentanillaId}
                    onSelect={(id) => {
                      setDraftVentanillaId(id);
                      setMensajeRelevoConfig(null);
                    }}
                    items={ventanillas.map((v) => {
                      const libre = ventanillaDisponible(v);
                      const ocupanteUser = v.usuario_actual_username?.trim();
                      return {
                        id: v.id,
                        titulo: v.numero,
                        tituloCompleto: v.descripcion
                          ? `Ventanilla ${v.numero} · ${v.descripcion}`
                          : undefined,
                        libre,
                        seleccionable: true,
                        esMio: ocupanteUser === username,
                        ocupante: libre
                          ? undefined
                          : ocupanteUser
                            ? v.operador_sin_conexion
                              ? `Sin conexión · ${ocupanteUser}`
                              : `Ocupada · ${ocupanteUser}`
                            : "Ocupada",
                      };
                    })}
                  />
                )}
                {draftOcupadaPorOtro && draftVentanillaSeleccionada?.usuario_actual_username && (
                  <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-sm text-amber-950">
                    Esta ventanilla está ocupada por{" "}
                    <strong>{draftVentanillaSeleccionada.usuario_actual_username}</strong>. Al continuar,
                    se cerrará su sesión e ingresarás tú a este puesto.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={!canContinue}
              onClick={() => void continuarFacturacion()}
              className="mt-4 w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {continuing ? "Asignando ventanilla…" : "Continuar a Facturación"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {(colaWsStatus === "reconnecting" ||
        colaWsStatus === "connecting" ||
        (typeof navigator !== "undefined" && !navigator.onLine)) && (
        <div
          className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900"
          role="status"
        >
          Sin conexión · intentando reconectar automáticamente…
        </div>
      )}
      <header className="border-b border-gray-200 bg-white px-4 py-3 shadow-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-9 w-auto" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-slate-800">Ventanilla · Digiturno</p>
                {badgeModuloOperativo}
              </div>
              {cfg && (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-medium text-emerald-700">
                    {cfg.sedeNombre} · {cfg.salaNombre} · Ventanilla {cfg.ventanillaNumero}
                  </p>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                    {colaWsStatus === "open" ? (
                      <>
                        <span className="relative flex h-2 w-2">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                        </span>
                        En vivo
                      </>
                    ) : colaWsStatus === "connecting" || colaWsStatus === "reconnecting" ? (
                      <>
                        <span className="h-2 w-2 rounded-full bg-amber-400" />
                        Reconectando…
                      </>
                    ) : null}
                  </span>
                  <div className="relative flex w-full flex-wrap items-center gap-2">
                    {modoDesconectado ? (
                      <>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          <PauseCircle className="h-3.5 w-3.5" />
                          Desconectado · Sin recepción de fichas
                        </span>
                        <span className="tabular-nums text-[11px] font-bold text-amber-800">
                          {formatPausaCronometro(pausaElapsed)}
                        </span>
                        {motivoPausa && (
                          <span className="text-[11px] text-slate-600">· {motivoPausa}</span>
                        )}
                        <button
                          type="button"
                          disabled={cambiandoConexion}
                          onClick={() => void volverAConectar()}
                          className="rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Volver a conectarme
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-tour="fact-estado-conexion"
                        onClick={() => {
                          if (guiaTourActivaRef.current) return;
                          setPopoverPausaAbierto((v) => !v);
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                      >
                        En línea · Recibiendo fichas
                      </button>
                    )}
                    {(popoverPausaAbierto || guiaPreviewPausa) && !modoDesconectado && (
                      <div
                        data-tour="fact-popover-pausa"
                        className={`absolute left-0 top-full mt-2 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg ${
                          guiaPreviewPausa ? "z-[1000000001]" : "z-20"
                        }`}
                      >
                        <p className="text-xs font-semibold text-slate-800">Motivo de la pausa</p>
                        <CustomSelect
                          className="mt-2"
                          value={motivoSeleccion}
                          options={[...MOTIVOS_PAUSA_OPCIONES]}
                          onChange={(v) => setMotivoSeleccion(String(v))}
                        />
                        <div className="mt-3 flex justify-end gap-2">
                          <button
                            type="button"
                            className="rounded-lg px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                            onClick={() => setPopoverPausaAbierto(false)}
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            data-tour="fact-confirmar-pausa"
                            disabled={cambiandoConexion}
                            onClick={() => void confirmarPausa()}
                            className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
                          >
                            Confirmar pausa
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <p
                    data-tour="fact-letras-asignadas"
                    className="flex w-full flex-wrap items-center text-[11px] text-slate-600"
                  >
                    <span className="font-medium text-slate-500">Atiende:</span>{" "}
                    {letrasAsignadas.length === 0 ? (
                      <span>Sin servicios asignados</span>
                    ) : (
                      <>
                        <span>
                          {letrasAsignadas[0].letra} · {letrasAsignadas[0].nombre_eps}
                        </span>
                        {letrasAsignadas.length >= 2 && (
                          <button
                            type="button"
                            title="Ver todos los servicios que atiende esta ventanilla"
                            onClick={() => setModalServiciosAtiende(true)}
                            className="ml-1.5 inline-flex cursor-pointer items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                          >
                            ...
                          </button>
                        )}
                      </>
                    )}
                  </p>
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {isConfigured && cfg && desktopPermission === "default" && (
              <button
                type="button"
                onClick={() => void requestDesktopPermission()}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                title="Activar notificaciones de escritorio"
              >
                <Bell className="h-4 w-4" />
              </button>
            )}
            <InteractiveGuideSwitch
              steps={facturacionGuideSteps}
              menuItems={FACTURACION_GUIDE_MENU}
              onTourStart={() => {
                guiaTourActivaRef.current = true;
              }}
              onTourEnd={limpiarGuiaFacturacionUi}
            />
            <button
              type="button"
              data-tour="fact-liberar-ventanilla"
              onClick={() => void handleLiberarAtrapado()}
              className="rounded-xl border border-amber-200 px-3 py-2 text-xs text-amber-800 hover:bg-amber-50"
              title="Libera turnos sin cerrar y los envía a espera de médico"
            >
              ¿Ventanilla bloqueada? Liberar turno atrapado
            </button>
            <button
              type="button"
              data-tour="fact-cambiar-ventanilla"
              onClick={() => void handleCambiarVentanilla()}
              className="rounded-xl border border-gray-200 px-3 py-2 hover:border-rose-200 hover:text-rose-600"
            >
              Cambiar ventanilla
            </button>
            {botonMiProduccion}
            {rol === "ADMIN" && (
              <Link to="/admin" className="rounded-xl border border-gray-200 px-3 py-2 text-rose-600 hover:bg-rose-50">
                ← Volver a Admin
              </Link>
            )}
            <button type="button" onClick={() => void handleLogout()} className="rounded-xl border border-gray-200 px-3 py-2 hover:bg-slate-50">
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>
      {modalMiProduccion}

      <main className="mx-auto max-w-6xl space-y-6 p-4">
        {turnoAtrapadoAlerta && (
          <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium text-amber-900">
              Se detectó un turno previo sin cerrar en esta ventanilla
              {turnoAtrapadoAlerta ? ` (${turnoAtrapadoAlerta})` : ""}.
            </p>
            <button
              type="button"
              onClick={() => void handleLiberarAtrapado()}
              className="shrink-0 rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
            >
              Liberar y enviar a médico
            </button>
          </div>
        )}
        <section
          data-tour="fact-llamar-siguiente"
          className="relative rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
        >
          {!turnoActual ? (
            <div className="text-center">
              {bloquearNuevasFichas && (
                <div className="mx-auto mb-4 max-w-lg rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-950">
                  <div className="flex flex-col items-center gap-2 sm:flex-row sm:text-left">
                    <Coffee className="h-8 w-8 shrink-0 text-amber-700" aria-hidden />
                    <div>
                      <p className="font-semibold">Modo Desconectado Activo</p>
                      <p className="mt-0.5 text-amber-900/90">
                        No te llegarán nuevas fichas hasta que vuelvas a conectarte.
                      </p>
                      <button
                        type="button"
                        disabled={cambiandoConexion}
                        onClick={() => void volverAConectar()}
                        className="mt-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Volver a conectarme
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {sinLetrasAsignadas && (
                <div className="mx-auto mb-4 max-w-lg rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  Esta ventanilla no tiene letras asignadas. Configúralas en Administración → Digiturno.
                </div>
              )}
              <p className="text-slate-600">
                {bloquearNuevasFichas
                  ? "Cola en pausa · modo desconectado"
                  : `${cola.length} ficha(s) en espera`}
              </p>
              {autoCountdown != null && !bloquearNuevasFichas && (
                <div className="mx-auto mt-4 flex max-w-lg flex-col items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-950">
                  <p className="text-center font-medium leading-snug">
                    Esperando desplazamiento del paciente · Llamado automático en{" "}
                    {formatLlamadoAutomaticoTiempo(autoCountdown)}
                    {autoCountdownPausado ? " (pausado)" : ""}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void ejecutarLlamadoAutomatico()}
                      className="rounded-lg bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800"
                    >
                      Llamar ahora
                    </button>
                    <button
                      type="button"
                      onClick={() => setAutoCountdownPausado((p) => !p)}
                      className="rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-900 hover:bg-violet-100"
                    >
                      {autoCountdownPausado ? "Reanudar" : "Pausar"}
                    </button>
                  </div>
                </div>
              )}
              <button
                type="button"
                disabled={tieneTurnoActivo || sinLetrasAsignadas || bloquearNuevasFichas}
                onClick={() => void llamarSiguiente()}
                className="mt-4 rounded-xl bg-rose-600 px-6 py-3 text-lg font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Llamar siguiente ficha
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="absolute right-4 top-4 max-w-[14rem] text-right sm:max-w-xs">
                {normalizeEstadoTurno(turnoActual.estado) === ESTADO_LLAMADO_FACTURACION && (
                  <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
                    Llamado en TV · Pendiente iniciar atención
                  </span>
                )}
                {normalizeEstadoTurno(turnoActual.estado) === ESTADO_EN_ATENCION_FACTURACION && (
                  <div className="inline-flex flex-col items-end gap-1 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                      <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                      </span>
                      En atención
                    </span>
                    <span className="tabular-nums text-2xl font-bold text-emerald-700">
                      {formatElapsedSeconds(elapsedSeconds)}
                    </span>
                  </div>
                )}
              </div>

              <div className="pr-0 sm:pr-40">
                <p className="text-5xl font-black text-rose-600">{turnoActual.codigo_ficha}</p>
                <p className="mt-2 text-sm font-medium text-slate-700">
                  {turnoActual.paciente_cedula || "—"} · {etiquetaPrioridadTurno(turnoActual)}
                </p>
                <ReasignacionActivaPill turno={turnoActual} />
              </div>

              <div className="flex flex-wrap gap-2">
                {normalizeEstadoTurno(turnoActual.estado) === ESTADO_LLAMADO_FACTURACION && (
                  <>
                    <ActionBtn label="Re-llamar en TV" onClick={() => void handleReLlamarTv()} />
                    <ActionBtn
                      label="Iniciar atención"
                      variant="accent"
                      onClick={() => void handleIniciarAtencion()}
                    />
                    <ActionBtn
                      label="Reasignar ventanilla / piso"
                      onClick={abrirModalReasignar}
                    />
                    <ActionBtn label="No presentado" onClick={() => void handleNoPresentado()} />
                  </>
                )}
                {normalizeEstadoTurno(turnoActual.estado) === ESTADO_EN_ATENCION_FACTURACION && (
                  <button
                    type="button"
                    onClick={() => void handleFinalizarFacturacion()}
                    className="rounded-xl bg-[#E11D48] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-rose-700"
                  >
                    {rol === "AUTORIZACIONES"
                      ? "Finalizar autorización"
                      : "Finalizar facturación (Enviar a médico)"}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        <section
          data-tour="fact-consulta-paciente"
          className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 shrink-0">
              <div className="flex items-center gap-2">
                <UserSearch className="h-5 w-5 text-slate-500" aria-hidden />
                <h2 className="text-base font-semibold text-slate-800">Consulta rápida de paciente</h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">Verifica datos y citas del paciente por documento.</p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center lg:max-w-xl lg:flex-1 lg:justify-end">
              <div className="relative flex-1">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Ingresa número de cédula..."
                  value={cedulaConsulta}
                  disabled={consultandoCedula}
                  onChange={(e) => setCedulaConsulta(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void consultarPacientePorCedula();
                    }
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-9 text-sm text-slate-900 outline-none ring-rose-200 transition focus:border-rose-300 focus:ring-2 disabled:opacity-60"
                />
                {cedulaConsulta.trim() !== "" && !consultandoCedula && (
                  <button
                    type="button"
                    aria-label="Limpiar cédula"
                    onClick={() => setCedulaConsulta("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={consultandoCedula || !cedulaConsulta.trim()}
                onClick={() => void consultarPacientePorCedula()}
                className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {consultandoCedula ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    Consultando…
                  </>
                ) : (
                  "Consultar"
                )}
              </button>
            </div>
          </div>
        </section>

        <section
          data-tour="fact-cola-vivo"
          className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
        >
          <h2 className="text-lg font-semibold text-slate-800">Cola en vivo</h2>
          <table className="mt-3 min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-2 py-2">#</th>
                <th className="px-2 py-2">Ficha</th>
                <th className="px-2 py-2">Prioridad</th>
                <th className="px-2 py-2">Paciente</th>
                <th className="px-2 py-2">Origen / Estado</th>
                <th className="px-2 py-2">Min. espera</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {cola.map((t, idx) => {
                const prioritaria = esPrioritariaColaFacturacion(t);
                const destacada = highlightedTurnoIds.has(t.id);
                const rowClass = prioritaria
                  ? "bg-red-50/90 hover:bg-red-100/80 border-l-4 border-l-red-500"
                  : destacada
                    ? "bg-rose-50"
                    : "";
                return (
                <tr
                  key={t.id}
                  className={`transition-colors duration-500 ${rowClass}`}
                >
                  <td className="px-2 py-2">{idx + 1}</td>
                  <td className="px-2 py-2 font-bold text-rose-600">{t.codigo_ficha}</td>
                  <td className="px-2 py-2">
                    <PrioridadTurnoBadge turno={t} prioritario={prioritaria} />
                  </td>
                  <td className="px-4 py-3.5 text-sm font-medium text-slate-700">
                    {t.paciente_cedula || "—"}
                  </td>
                  <td className="px-2 py-2 align-top">
                    <ReasignacionColaCell turno={t} />
                  </td>
                  <td className="px-2 py-2 tabular-nums">{(t.minutos_espera ?? 0).toFixed(0)}</td>
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      disabled={tieneTurnoActivo || sinLetrasAsignadas || bloquearNuevasFichas}
                      title={
                        bloquearNuevasFichas
                          ? "Activa el switch de conexión para volver a recibir fichas"
                          : sinLetrasAsignadas
                          ? "Asigne letras a esta ventanilla en Administración"
                          : tieneTurnoActivo
                            ? "Gestiona el turno activo antes de llamar otro paciente"
                            : undefined
                      }
                      className={
                        tieneTurnoActivo || sinLetrasAsignadas || bloquearNuevasFichas
                          ? "cursor-not-allowed text-xs text-slate-300 pointer-events-none"
                          : "text-xs text-rose-600 underline hover:text-rose-700"
                      }
                      onClick={() => {
                        if (!cfg?.ventanillaId || tieneTurnoActivo || sinLetrasAsignadas || bloquearNuevasFichas)
                          return;
                        void (async () => {
                          try {
                            const turno = await api.digiturno.llamarTurno(token, t.id, cfg.ventanillaId);
                            aplicarTurnoActivo(turno);
                            await reloadCola();
                          } catch (e) {
                            if (!manejarConflictoTurno(e)) {
                              toast.error(e instanceof Error ? e.message : "Error al llamar");
                            }
                          }
                        })();
                      }}
                    >
                      Llamar
                    </button>
                  </td>
                </tr>
              );
              })}
            </tbody>
          </table>
        </section>
      </main>

      {consultaPaciente?.encontrado && (
        <CncitPacienteModal
          data={consultaPaciente}
          onClose={cerrarModalConsultaPaciente}
          subtitle="Verifique los datos y citas del paciente."
          primaryLabel="Cerrar"
        />
      )}

      {cfg && (
        <ServiciosVentanillaAtiendeModal
          open={modalServiciosAtiende}
          onClose={() => setModalServiciosAtiende(false)}
          sedeNombre={cfg.sedeNombre}
          salaNombre={cfg.salaNombre}
          ventanillaNumero={cfg.ventanillaNumero}
          letras={letrasAsignadas}
        />
      )}

      <Modal
        open={modalReasignar}
        title="Reasignar ventanilla / piso"
        onClose={() => setModalReasignar(false)}
        onSubmit={submitReasignarDestino}
        submitLabel="Confirmar reasignación"
      >
        {cfg && (
          <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
            Ubicación actual:{" "}
            <span className="font-medium">
              {cfg.sedeNombre} · {cfg.salaNombre} · Ventanilla {cfg.ventanillaNumero}
            </span>
          </p>
        )}
        {cargandoDestinos ? (
          <p className="text-sm text-slate-500">Cargando pisos y ventanillas…</p>
        ) : (
          <>
            <label className="block text-sm text-slate-600">
              Piso / sala destino
              <CustomSelect
                className="mt-1"
                value={salaDestinoId}
                options={(destinosReasignacion?.salas ?? []).map((s) => ({
                  value: s.sala_id,
                  label: s.sala_nombre,
                }))}
                onChange={(v) => {
                  setSalaDestinoId(Number(v));
                  setVentanillaDestinoKey("");
                }}
              />
            </label>
            <label className="mt-3 block text-sm text-slate-600">
              Ventanilla destino
              <CustomSelect
                className="mt-1"
                value={ventanillaDestinoKey}
                searchable
                options={[
                  { value: "cola", label: "Cola general del piso / sala" },
                  ...ventanillasDestinoFiltradas.map((v) => ({
                    value: String(v.id),
                    label: `Ventanilla ${v.numero}`,
                  })),
                ]}
                onChange={(v) => setVentanillaDestinoKey(String(v))}
              />
            </label>
          </>
        )}
      </Modal>
    </div>
  );
}

function ServiciosVentanillaAtiendeModal({
  open,
  onClose,
  sedeNombre,
  salaNombre,
  ventanillaNumero,
  letras,
}: {
  open: boolean;
  onClose: () => void;
  sedeNombre: string;
  salaNombre: string;
  ventanillaNumero: string;
  letras: DigiturnoLetraMini[];
}) {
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

  if (!open) return null;

  const total = letras.length;

  return createPortal(
    <div
      className="fixed inset-0 z-50 m-0 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="w-full max-w-md transform overflow-hidden rounded-2xl bg-white shadow-xl transition-all"
        role="dialog"
        aria-modal="true"
        aria-labelledby="servicios-ventanilla-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="min-w-0">
            <h3 id="servicios-ventanilla-title" className="text-lg font-semibold text-slate-800">
              Servicios que atiende la ventanilla
            </h3>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <span>
                {sedeNombre} · {salaNombre} · Ventanilla {ventanillaNumero}
              </span>
              <span className="inline-flex rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                {total} asignado{total === 1 ? "" : "s"}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xl leading-none text-slate-400 hover:bg-slate-50 hover:text-slate-600"
            aria-label="Cerrar"
          >
            ×
          </button>
        </div>
        <div className="max-h-80 space-y-2 overflow-y-auto px-5 py-4">
          {letras.map((l) => (
            <div
              key={l.id}
              className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-2.5"
            >
              <span className="inline-flex shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-bold text-rose-700">
                {l.letra}
              </span>
              <span className="text-sm text-slate-800">{l.nombre_eps}</span>
            </div>
          ))}
        </div>
        <div className="flex justify-end border-t border-gray-100 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ActionBtn({
  label,
  onClick,
  disabled,
  variant = "default",
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  variant?: "default" | "primary" | "accent";
}) {
  const variantClass =
    variant === "primary"
      ? "border-rose-600 bg-rose-600 font-semibold text-white hover:bg-rose-700"
      : variant === "accent"
        ? "border-rose-400 bg-rose-50 font-semibold text-rose-800 ring-1 ring-rose-200 hover:bg-rose-100"
        : "border-gray-200 bg-white hover:border-rose-300 hover:text-rose-600";
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rounded-xl border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-60 ${variantClass}`}
    >
      {label}
    </button>
  );
}