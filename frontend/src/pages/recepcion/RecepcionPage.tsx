import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Loader2, MapPin, Printer, RefreshCw, X } from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import toast from "react-hot-toast";

import {
  InteractiveGuideSwitch,
  type GuideStepItem,
} from "../../components/InteractiveGuideSwitch";
import { BrandLogo } from "../../components/BrandLogo";
import { AdminLoader } from "../../components/admin/AdminLoader";
import { Modal } from "../../components/admin/Modal";
import { CncitPacienteModal } from "../../components/digiturno/CncitPacienteModal";
import { PrioridadTurnoBadge } from "../../components/digiturno/PrioridadTurnoBadge";
import { CustomSelect } from "../../components/ui/CustomSelect";
import {
  clearRecepcionConfig,
  clearRecepcionSessionStorage,
  loadRecepcionConfig,
  loadStoredAuthSession,
  saveRecepcionConfig,
  type RecepcionStoredConfig,
} from "../../constants/storage";
import { useAuth } from "../../context/AuthContext";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";
import { useSedeSalaCatalog } from "../../hooks/useSedeSalaCatalog";
import { useRecepcionConfigWs } from "../../hooks/useRecepcionConfigWs";
import { api } from "../../lib/api";
import { formatDigiturnoTimeBogota, todayIsoBogota } from "../../lib/dateBogota";
import { formatVentanillaLabel } from "../../lib/formatVentanillaLabel";
import {
  esPrioridadTiempoLimite,
  etiquetaDoblePrioridad,
  etiquetaPrioridadTurno,
} from "../../lib/digiturnoPrioridad";
import { buildThermalTicketPayload, printThermalTicket } from "../../lib/thermalTicketPrint";
import type {
  DigiturnoDestinosReasignacion,
  DigiturnoLetra,
  DigiturnoPrioridad,
  DigiturnoTurno,
  PacienteDigiturnoConsulta,
  RecepcionMiConfig,
  Sala,
} from "../../types";

const ITEMS_PER_PAGE = 10;

const ESTADOS_REASIGN_VENTANILLA_PISO = new Set([
  "EN_ESPERA_FACTURACION",
  "NO_PRESENTADO",
  "LLAMADO_FACTURACION",
]);

function puedeReasignarVentanillaPiso(turno: DigiturnoTurno): boolean {
  return ESTADOS_REASIGN_VENTANILLA_PISO.has(turno.estado);
}

function etiquetaVentanillaFicha(turno: DigiturnoTurno): string | null {
  if (turno.ventanilla_nombre?.trim()) return turno.ventanilla_nombre.trim();
  if (turno.ventanilla_numero?.trim()) {
    return formatVentanillaLabel(turno.ventanilla_numero);
  }
  return null;
}
const FICHAS_POLL_MS = 20_000;

const RECEPCION_GENERAR_FICHA_VALIDACION_TOAST_ID = "recepcion-generar-ficha-validacion";

const CEDULA_SIN_REGISTRO_STORAGE = "SIN_CEDULA";

function etiquetaCedulaFicha(c?: string | null): string {
  const t = (c ?? "").trim();
  if (!t || t.toUpperCase() === CEDULA_SIN_REGISTRO_STORAGE) return "Sin cédula";
  return t;
}

function mensajeValidacionGenerarFicha(input: {
  cfg: RecepcionStoredConfig | null;
  cedula: string;
  salaDestinoId: number | null;
  letraId: number | null;
  prioridadId: number | null;
  pedirCedula: boolean;
}): string | null {
  const partes: string[] = [];
  if (!input.cfg) partes.push("seleccionar la sede del puesto");
  if (input.pedirCedula && !input.cedula.trim()) partes.push("ingresar la cédula");
  if (input.salaDestinoId == null) partes.push("seleccionar la sala / piso destino");
  if (input.letraId == null) partes.push("seleccionar la EPS / letra");
  if (input.prioridadId == null) partes.push("seleccionar la prioridad");
  if (partes.length === 0) return null;
  if (partes.length === 1) {
    return `No se puede generar la ficha: falta ${partes[0]}.`;
  }
  const ultima = partes.pop()!;
  return `No se puede generar la ficha: falta ${partes.join(", ")} y ${ultima}.`;
}

function GenerarFichaValidacionToast({
  message,
  toastId,
  visible,
}: {
  message: string;
  toastId: string;
  visible: boolean;
}) {
  return (
    <div
      role="alert"
      aria-live="polite"
      className={`pointer-events-auto flex max-w-[min(100vw-2rem,26rem)] items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950 shadow-lg transition-opacity ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    >
      <span className="min-w-0 flex-1 leading-snug">{message}</span>
      <button
        type="button"
        onClick={() => toast.dismiss(toastId)}
        className="shrink-0 rounded-lg p-1 text-amber-800 hover:bg-amber-100 focus:outline-none focus:ring-2 focus:ring-amber-300"
        aria-label="Cerrar aviso"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

function showGenerarFichaValidacionToast(message: string) {
  toast.custom(
    (t) => (
      <GenerarFichaValidacionToast message={message} toastId={t.id} visible={t.visible} />
    ),
    {
      id: RECEPCION_GENERAR_FICHA_VALIDACION_TOAST_ID,
      duration: 4_500,
      position: "top-right",
    },
  );
}

const RECEPCION_GUIDE_STEPS: GuideStepItem[] = [
  {
    id: "emision",
    title: "Emisión de ficha (Vista general)",
    element: '[data-tour="recepcion-card-emision"]',
    popover: {
      title: "Emisión de ficha",
      description:
        "Desde este panel registras la llegada de cada paciente, defines su prioridad, ubicación destino y emites su turno impreso.",
      side: "bottom",
      align: "start",
    },
  },
  {
    id: "prioridad",
    title: "1. Seleccionar Prioridad",
    element: '[data-tour="recepcion-prioridad"]',
    popover: {
      title: "Prioridad",
      description:
        "Elige si el paciente tiene atención preferencial (Niños menores, Adulto mayor, Embarazadas, Discapacitados, Tiempo límite) o déjalo en General.",
      side: "bottom",
    },
  },
  {
    id: "cedula",
    title: "2. Consultar Cédula del Paciente",
    element: '[data-tour="recepcion-cedula"]',
    popover: {
      title: "Cédula del paciente",
      description:
        "Escribe aquí el número de documento del paciente y presiona 'Consultar' (o Enter) para traer automáticamente sus datos y citas del día desde el sistema.",
      side: "bottom",
    },
  },
  {
    id: "sala",
    title: "3. Elegir Sala / Piso destino",
    element: '[data-tour="recepcion-sala-destino"]',
    popover: {
      title: "Sala / Piso destino",
      description:
        "Selecciona la sala o piso de esta sede hacia donde debe dirigirse el paciente. Al elegirla, se habilitarán abajo las fichas/EPS permitidas para esa ubicación.",
      side: "top",
    },
  },
  {
    id: "eps",
    title: "4. Seleccionar EPS / Letra",
    element: '[data-tour="recepcion-eps-letra"]',
    popover: {
      title: "EPS / Letra",
      description:
        "Escoge el servicio o EPS correspondiente al trámite del paciente (puedes usar el buscador rápido de la derecha si hay varias opciones).",
      side: "top",
    },
  },
  {
    id: "generar",
    title: "5. Generar ficha e impresión térmica",
    element: '[data-tour="recepcion-generar-ficha"]',
    popover: {
      title: "Generar ficha",
      description:
        "Al presionar este botón se crea el turno en la cola de la sala elegida y se abre automáticamente el comprobante térmico de 80mm listo para entregar al paciente.",
      side: "top",
    },
  },
  {
    id: "fichas-hoy",
    title: "6. Historial de Fichas emitidas hoy",
    element: '[data-tour="recepcion-fichas-hoy"]',
    popover: {
      title: "Fichas emitidas hoy",
      description:
        "Despliega esta sección para revisar todas las fichas generadas hoy en la sede activa, su destino asignado y su estado actual.",
      side: "top",
    },
  },
];

function formatHoyCorto(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `Hoy · ${d}/${m}/${y}`;
}

const inputClass =
  "w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100";

export default function RecepcionPage() {
  useDocumentTitle("Recepción · Digiturno");
  const { token, username, rol, logout, isAuthenticated } = useAuth();
  const userKey = username ?? "";

  const [isConfigured, setIsConfigured] = useState(false);
  const [cfg, setCfg] = useState<RecepcionStoredConfig | null>(null);
  const [validatingSession, setValidatingSession] = useState(true);

  const [draftSedeId, setDraftSedeId] = useState<number | "">("");
  const [savingSede, setSavingSede] = useState(false);
  const [salasSede, setSalasSede] = useState<Sala[]>([]);
  const [salaDestinoId, setSalaDestinoId] = useState<number | null>(null);

  const [letrasEmision, setLetrasEmision] = useState<DigiturnoLetra[]>([]);
  const [letrasCatalogo, setLetrasCatalogo] = useState<DigiturnoLetra[]>([]);
  const [sinAsignacionSala, setSinAsignacionSala] = useState(false);
  const [loadingLetrasSala, setLoadingLetrasSala] = useState(false);
  const [prioridades, setPrioridades] = useState<DigiturnoPrioridad[]>([]);
  const [cedula, setCedula] = useState("");
  const [pacienteNombreDetectado, setPacienteNombreDetectado] = useState<string | null>(null);
  const [consultandoCedula, setConsultandoCedula] = useState(false);
  const [consultaCncit, setConsultaCncit] = useState<PacienteDigiturnoConsulta | null>(null);
  const [epsFiltro, setEpsFiltro] = useState("");
  const [fechaOperativa, setFechaOperativa] = useState(() => todayIsoBogota());
  const [currentPage, setCurrentPage] = useState(1);
  const [letraId, setLetraId] = useState<number | null>(null);
  const [prioridadId, setPrioridadId] = useState<number | null>(null);
  const [conTiempoLimite, setConTiempoLimite] = useState(false);
  const [turnos, setTurnos] = useState<DigiturnoTurno[]>([]);
  const [isFichasOpen, setIsFichasOpen] = useState(false);
  const [fichasLoading, setFichasLoading] = useState(false);
  const [, setNeedsRefresh] = useState(false);
  const [totalFichasHoy, setTotalFichasHoy] = useState(0);
  const isFichasOpenRef = useRef(false);
  const refreshFichasBadgeRef = useRef<() => Promise<void>>(async () => {});
  const fetchFichasHoyRef = useRef<() => Promise<void>>(async () => {});
  const [busqueda, setBusqueda] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState("");
  const [ticket, setTicket] = useState<DigiturnoTurno | null>(null);
  const [reasignar, setReasignar] = useState<DigiturnoTurno | null>(null);
  const [nuevaLetra, setNuevaLetra] = useState<number | "">("");
  const [nuevaPrioridad, setNuevaPrioridad] = useState<number | "">("");
  const [generandoFicha, setGenerandoFicha] = useState(false);
  const [reasignarDestino, setReasignarDestino] = useState<DigiturnoTurno | null>(null);
  const [destinosReasignacion, setDestinosReasignacion] = useState<DigiturnoDestinosReasignacion | null>(
    null,
  );
  const [salaDestinoReasignId, setSalaDestinoReasignId] = useState<number | "">("");
  const [ventanillaDestinoReasignKey, setVentanillaDestinoReasignKey] = useState("");
  const [cargandoDestinosReasign, setCargandoDestinosReasign] = useState(false);
  const [guardandoReasignDestino, setGuardandoReasignDestino] = useState(false);
  const [recepcionMiConfig, setRecepcionMiConfig] = useState<RecepcionMiConfig | null>(null);

  const pedirCedula = recepcionMiConfig?.pedir_cedula ?? true;
  const sinAccesosActivos = recepcionMiConfig?.sin_accesos_activos === true;

  const fetchRecepcionMiConfig = useCallback(async () => {
    if (!token) return;
    try {
      const mc = await api.digiturno.recepcionMiConfig(token);
      setRecepcionMiConfig(mc);
    } catch {
      setRecepcionMiConfig(null);
    }
  }, [token]);

  useEffect(() => {
    void fetchRecepcionMiConfig();
  }, [fetchRecepcionMiConfig]);

  useRecepcionConfigWs(token, username, () => {
    void fetchRecepcionMiConfig();
  });

  const noopSala = useCallback(() => {}, []);
  const { sedes } = useSedeSalaCatalog(
    token,
    draftSedeId,
    setDraftSedeId,
    noopSala,
    noopSala,
    { preselectDefaults: false },
  );

  useEffect(() => {
    if (!token || !cfg?.sedeId) {
      setSalasSede([]);
      return;
    }
    if (recepcionMiConfig) {
      const sede = recepcionMiConfig.sedes.find((s) => s.id === cfg.sedeId);
      setSalasSede(
        (sede?.salas ?? [])
          .filter((s) => s.activo !== false)
          .map(
            (s): Sala => ({
              id: s.id,
              sede_id: s.sede_id,
              nombre: s.nombre,
              activo: s.activo,
            }),
          ),
      );
      return;
    }
    void api
      .getSalas(token, cfg.sedeId)
      .then((rows) => setSalasSede((rows as Sala[]).filter((s) => s.activo !== false)))
      .catch(() => setSalasSede([]));
  }, [token, cfg?.sedeId, recepcionMiConfig]);

  const sedesSetup = useMemo(() => {
    if (!recepcionMiConfig || recepcionMiConfig.sin_accesos_activos) {
      if (recepcionMiConfig?.sin_accesos_activos) return [];
      return sedes;
    }
    return recepcionMiConfig.sedes.map((s) => ({
      id: s.id,
      nombre: s.nombre,
      activo: s.activo,
    }));
  }, [sedes, recepcionMiConfig]);

  useEffect(() => {
    if (isConfigured || !recepcionMiConfig || recepcionMiConfig.sin_accesos_activos) return;
    if (sedesSetup.length === 1 && draftSedeId === "") {
      setDraftSedeId(sedesSetup[0].id);
    }
  }, [isConfigured, recepcionMiConfig, sedesSetup, draftSedeId]);

  useEffect(() => {
    if (salaDestinoId == null || salasSede.length === 0) return;
    if (!salasSede.some((s) => s.id === salaDestinoId)) {
      setSalaDestinoId(null);
      setLetraId(null);
    }
  }, [salasSede, salaDestinoId]);

  useEffect(() => {
    if (salasSede.length === 1) {
      const onlyId = salasSede[0].id;
      if (salaDestinoId !== onlyId) setSalaDestinoId(onlyId);
    }
  }, [salasSede, salaDestinoId]);

  useEffect(() => {
    if (!username || !cfg || !recepcionMiConfig) return;
    const sedePermitida =
      !recepcionMiConfig.sin_accesos_activos &&
      recepcionMiConfig.sedes.some((s) => s.id === cfg.sedeId);
    if (!sedePermitida) {
      clearRecepcionConfig(username);
      setCfg(null);
      setIsConfigured(false);
      setDraftSedeId("");
      setSalasSede([]);
      setSalaDestinoId(null);
    }
  }, [username, cfg, recepcionMiConfig]);

  const salaNombreById = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of salasSede) map.set(s.id, s.nombre);
    return map;
  }, [salasSede]);

  useEffect(() => {
    if (!token || !username) {
      setValidatingSession(false);
      return;
    }
    const stored = loadRecepcionConfig(username);
    if (!stored) {
      setValidatingSession(false);
      return;
    }
    if (recepcionMiConfig === null && sedes.length === 0) return;

    const allowedSedes =
      recepcionMiConfig && !recepcionMiConfig.sin_accesos_activos
        ? recepcionMiConfig.sedes
        : sedes.map((s) => ({ id: s.id, nombre: s.nombre, activo: s.activo, salas: [] }));
    const sede = allowedSedes.find((s) => s.id === stored.sedeId) ?? sedes.find((s) => s.id === stored.sedeId);
    if (!sede) {
      clearRecepcionConfig(username);
      setValidatingSession(false);
      return;
    }

    setCfg(stored);
    setIsConfigured(true);
    setDraftSedeId(stored.sedeId);
    setValidatingSession(false);
  }, [token, username, sedes, recepcionMiConfig]);

  const guideSteps = useMemo(
    () =>
      pedirCedula
        ? RECEPCION_GUIDE_STEPS
        : RECEPCION_GUIDE_STEPS.filter((s) => s.id !== "cedula"),
    [pedirCedula],
  );

  useEffect(() => {
    const onPageHide = (event: PageTransitionEvent) => {
      if (event.persisted) return;
      const nav = performance.getEntriesByType("navigation")[0] as
        | PerformanceNavigationTiming
        | undefined;
      if (nav?.type === "reload") return;

      const session = loadStoredAuthSession();
      if (!session?.token || !loadRecepcionConfig(userKey)) return;
      void fetch("/api/digiturno/recepcion/desconectar", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.token}` },
        keepalive: true,
      });
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [userKey]);

  useEffect(() => {
    if (!token || !isConfigured || !cfg?.sedeId) return;
    void api.digiturno
      .listLetras(token, { soloActivas: true })
      .then((rows) => setLetrasCatalogo(Array.isArray(rows) ? rows : []));
    void api.digiturno
      .listPrioridades(token, true)
      .then((rows) => setPrioridades(Array.isArray(rows) ? rows : []));
  }, [token, isConfigured, cfg?.sedeId]);

  useEffect(() => {
    if (!token || !isConfigured || !cfg?.sedeId || salaDestinoId == null) {
      setLetrasEmision([]);
      setSinAsignacionSala(false);
      setLetraId(null);
      return;
    }
    let cancelled = false;
    setLoadingLetrasSala(true);
    setLetraId(null);
    void api.digiturno
      .getRecepcionLetrasDisponibles(token, cfg.sedeId, salaDestinoId)
      .then((res) => {
        if (cancelled) return;
        const mini = res.letras ?? [];
        setLetrasEmision(
          mini.map((l) => ({
            id: l.id,
            letra: l.letra,
            nombre_eps: l.nombre_eps,
            activo: true,
            sede_id: cfg.sedeId,
            sede_nombre: cfg.sedeNombre ?? "",
          })),
        );
        setSinAsignacionSala(Boolean(res.sin_asignacion));
      })
      .catch(() => {
        if (!cancelled) {
          setLetrasEmision([]);
          setSinAsignacionSala(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLetrasSala(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, isConfigured, cfg?.sedeId, cfg?.sedeNombre, salaDestinoId]);

  const refreshFichasBadgeOnly = useCallback(async () => {
    if (!token || !isConfigured || !cfg) return;
    try {
      const rows = await api.digiturno.listTurnosHoy(token, { sedeId: cfg.sedeId });
      setTotalFichasHoy(rows.length);
    } catch {
      /* badge opcional; no bloquear la UI */
    }
  }, [token, isConfigured, cfg]);

  const fetchFichasHoy = useCallback(async () => {
    if (!token || !isConfigured || !cfg) return;
    setFichasLoading(true);
    try {
      const rows = await api.digiturno.listTurnosHoy(token, {
        sedeId: cfg.sedeId,
        busqueda: busqueda || undefined,
        estado: estadoFiltro || undefined,
      });
      setTurnos(rows);
      if (!busqueda && !estadoFiltro) {
        setTotalFichasHoy(rows.length);
      }
      setNeedsRefresh(false);
    } finally {
      setFichasLoading(false);
    }
  }, [token, isConfigured, cfg, busqueda, estadoFiltro]);

  refreshFichasBadgeRef.current = refreshFichasBadgeOnly;
  fetchFichasHoyRef.current = fetchFichasHoy;

  const sedeIdOperativa = cfg?.sedeId;

  const imprimirTicketTurno = useCallback(
    (turno: DigiturnoTurno, salaDestinoNombre?: string) => {
      if (!cfg) {
        toast.error("Configure la sede antes de imprimir");
        return;
      }
      const fechaIso = turno.fecha_recepcion?.trim() || new Date().toISOString();
      const destino =
        salaDestinoNombre?.trim() ||
        turno.sala_nombre?.trim() ||
        salaNombreById.get(turno.sala_id) ||
        "—";
      printThermalTicket(
        buildThermalTicketPayload({
          sedeNombre: cfg.sedeNombre ?? "",
          salaNombre: destino,
          epsNombre: turno.nombre_eps?.trim() || "—",
          prioridadNombre: etiquetaPrioridadTurno(turno),
          fichaCodigo: turno.codigo_ficha?.trim() || "—",
          fechaRecepcionIso: fechaIso,
        }),
      );
    },
    [cfg, salaNombreById],
  );

  useEffect(() => {
    isFichasOpenRef.current = isFichasOpen;
  }, [isFichasOpen]);

  useEffect(() => {
    if (isConfigured) void refreshFichasBadgeOnly();
  }, [isConfigured, refreshFichasBadgeOnly]);

  useEffect(() => {
    if (!isConfigured || !isFichasOpen) return;
    void fetchFichasHoy();
  }, [isConfigured, isFichasOpen, busqueda, estadoFiltro, fetchFichasHoy]);

  useEffect(() => {
    if (!isConfigured || sedeIdOperativa == null) return;
    const tick = () => {
      void refreshFichasBadgeRef.current();
      if (isFichasOpenRef.current) void fetchFichasHoyRef.current();
    };
    const id = window.setInterval(tick, FICHAS_POLL_MS);
    return () => window.clearInterval(id);
  }, [isConfigured, sedeIdOperativa]);

  const checkOperationalDay = useCallback(() => {
    const hoy = todayIsoBogota();
    if (hoy !== fechaOperativa) {
      setFechaOperativa(hoy);
      setCurrentPage(1);
      setTurnos([]);
      setNeedsRefresh(true);
      void refreshFichasBadgeOnly();
      if (isFichasOpenRef.current) void fetchFichasHoy();
    }
  }, [fechaOperativa, refreshFichasBadgeOnly, fetchFichasHoy]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible") checkOperationalDay();
    };
    window.addEventListener("focus", checkOperationalDay);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", checkOperationalDay);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [checkOperationalDay]);

  useEffect(() => {
    setCurrentPage(1);
  }, [busqueda, estadoFiltro]);

  const letrasDisponibles = letrasEmision;

  const letrasFiltradas = useMemo(() => {
    const q = epsFiltro.trim().toLowerCase();
    const base = letrasDisponibles;
    if (!q) return base;
    return base.filter(
      (l) => l.letra.toLowerCase().includes(q) || l.nombre_eps.toLowerCase().includes(q),
    );
  }, [letrasDisponibles, epsFiltro]);

  useEffect(() => {
    if (letraId != null && !letrasDisponibles.some((l) => l.id === letraId)) {
      setLetraId(null);
    }
  }, [letrasDisponibles, letraId]);

  const totalPages = Math.max(1, Math.ceil(turnos.length / ITEMS_PER_PAGE));
  const pageSafe = Math.min(currentPage, totalPages);
  const fichasPaginadas = turnos.slice((pageSafe - 1) * ITEMS_PER_PAGE, pageSafe * ITEMS_PER_PAGE);
  const rangeStart = turnos.length === 0 ? 0 : (pageSafe - 1) * ITEMS_PER_PAGE + 1;
  const rangeEnd = Math.min(pageSafe * ITEMS_PER_PAGE, turnos.length);

  const prioridadDefault = useMemo(
    () => prioridades.find((p) => p.nivel_prioridad === 99) ?? prioridades[prioridades.length - 1],
    [prioridades],
  );

  useEffect(() => {
    if (prioridadId == null && prioridadDefault) setPrioridadId(prioridadDefault.id);
  }, [prioridadDefault, prioridadId]);

  const prioridadSeleccionada = useMemo(
    () => (prioridadId != null ? prioridades.find((p) => p.id === prioridadId) : undefined),
    [prioridades, prioridadId],
  );

  const esSoloTiempoLimite = Boolean(
    prioridadSeleccionada && esPrioridadTiempoLimite(prioridadSeleccionada.nombre),
  );

  const prioridadResumenEmision = useMemo(() => {
    if (!prioridadSeleccionada) return null;
    if (esSoloTiempoLimite) return prioridadSeleccionada.nombre.trim();
    if (conTiempoLimite) return etiquetaDoblePrioridad(prioridadSeleccionada.nombre);
    return prioridadSeleccionada.nombre.trim();
  }, [prioridadSeleccionada, esSoloTiempoLimite, conTiempoLimite]);

  const liberarPuestoActual = useCallback(async () => {
    if (!token) return;
    try {
      await api.digiturno.desconectarRecepcion(token);
    } catch {
      /* ignorar */
    }
  }, [token]);

  const puedeGenerarFicha =
    Boolean(cfg) &&
    !sinAccesosActivos &&
    (pedirCedula ? Boolean(cedula.trim()) : true) &&
    letraId != null &&
    prioridadId != null &&
    salaDestinoId != null;

  if (!isAuthenticated || !token) return <Navigate to="/login" replace />;

  if (validatingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50/60">
        <AdminLoader mensaje="Cargando puesto de recepción…" subtitulo="" />
      </div>
    );
  }

  const resetConfiguracionPuesto = () => {
    setDraftSedeId("");
    setSalasSede([]);
    setSalaDestinoId(null);
    setCfg(null);
    setIsConfigured(false);
  };

  const handleLogout = async () => {
    try {
      await liberarPuestoActual();
    } finally {
      clearRecepcionSessionStorage(userKey);
      resetConfiguracionPuesto();
      logout();
    }
  };

  const handleCambiarSede = async () => {
    await liberarPuestoActual();
    clearRecepcionSessionStorage(userKey);
    resetConfiguracionPuesto();
  };

  const conectarRecepcion = async () => {
    if (draftSedeId === "" || !userKey) return;
    const sede = sedesSetup.find((s) => s.id === draftSedeId) ?? sedes.find((s) => s.id === draftSedeId);
    if (!sede) return;
    if (
      recepcionMiConfig &&
      !recepcionMiConfig.todas_sedes_salas &&
      !recepcionMiConfig.sedes.some((s) => s.id === sede.id)
    ) {
      toast.error("No tiene acceso a esta sede.");
      return;
    }

    setSavingSede(true);
    try {
      const next: RecepcionStoredConfig = {
        sedeId: sede.id,
        sedeNombre: sede.nombre,
        configured: true,
        username: userKey,
      };
      saveRecepcionConfig(next, userKey);
      setCfg(next);
      setIsConfigured(true);
      setSalaDestinoId(null);
      toast.success("Recepción lista");
    } finally {
      setSavingSede(false);
    }
  };

  const onCedulaChange = (value: string) => {
    setCedula(value);
    setPacienteNombreDetectado(null);
    setConsultaCncit(null);
  };

  const consultarCedula = async () => {
    if (!cedula.trim() || consultandoCedula) return;
    setConsultandoCedula(true);
    try {
      const data = await api.digiturno.consultarPaciente(token, cedula.trim());
      const nombre =
        (data.paciente_nombre ?? data.nombre_completo ?? "").trim() || null;
      if (data.encontrado) {
        setPacienteNombreDetectado(nombre);
        setConsultaCncit(data);
      } else {
        setPacienteNombreDetectado(null);
        setConsultaCncit(null);
        toast("Sin cita registrada en CNCIT; puedes generar la ficha normalmente", {
          icon: "ℹ️",
          style: { background: "#f8fafc", color: "#475569" },
        });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error consultando paciente");
    } finally {
      setConsultandoCedula(false);
    }
  };

  const generarFicha = async (e: FormEvent) => {
    e.preventDefault();
    if (generandoFicha) return;
    const avisoValidacion = mensajeValidacionGenerarFicha({
      cfg,
      cedula,
      salaDestinoId,
      letraId,
      prioridadId,
      pedirCedula,
    });
    if (avisoValidacion) {
      showGenerarFichaValidacionToast(avisoValidacion);
      return;
    }
    if (!cfg || letraId == null || prioridadId == null || salaDestinoId == null) {
      return;
    }
    const destinoNombre = salaNombreById.get(salaDestinoId) ?? "";
    setGenerandoFicha(true);
    try {
      const turno = await api.digiturno.emitirTurno(token, {
        sede_id: cfg.sedeId,
        sala_id: salaDestinoId,
        letra_id: letraId,
        prioridad_id: prioridadId,
        tiene_tiempo_limite: !esSoloTiempoLimite && conTiempoLimite,
        paciente_cedula: cedula.trim(),
        paciente_nombre: cedula.trim() ? pacienteNombreDetectado : null,
      });
      const turnoTicket = { ...turno, sala_nombre: turno.sala_nombre || destinoNombre };
      setTicket(turnoTicket);
      requestAnimationFrame(() => {
        window.setTimeout(() => imprimirTicketTurno(turnoTicket, destinoNombre), 80);
      });
      toast.success(`Ficha generada: ${turno.codigo_ficha}`, { duration: 5_000 });
      setCedula("");
      setPacienteNombreDetectado(null);
      setConsultaCncit(null);
      setLetraId(null);
      if (prioridadDefault) setPrioridadId(prioridadDefault.id);
      setConTiempoLimite(false);
      setCurrentPage(1);
      setTotalFichasHoy((n) => n + 1);
      if (isFichasOpen) await fetchFichasHoy();
      else setNeedsRefresh(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo generar la ficha");
    } finally {
      setGenerandoFicha(false);
    }
  };

  const submitReasignar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!reasignar || nuevaLetra === "") return;
    try {
      const actualizado = await api.digiturno.reasignarLetra(token, reasignar.id, {
        nueva_letra_id: Number(nuevaLetra),
        nueva_prioridad_id: nuevaPrioridad === "" ? undefined : Number(nuevaPrioridad),
      });
      toast.success(`Ficha actualizada: ${actualizado.codigo_ficha}`);
      setReasignar(null);
      if (isFichasOpen) await fetchFichasHoy();
      else {
        setNeedsRefresh(true);
        void refreshFichasBadgeOnly();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    }
  };

  const abrirReasignarVentanillaPiso = (turno: DigiturnoTurno) => {
    if (!cfg?.sedeId) return;
    setReasignarDestino(turno);
    setSalaDestinoReasignId(turno.sala_id);
    setVentanillaDestinoReasignKey("");
    setCargandoDestinosReasign(true);
    void api.digiturno
      .destinosReasignacion(token, cfg.sedeId)
      .then((data) => setDestinosReasignacion(data))
      .catch((e) => {
        toast.error(e instanceof Error ? e.message : "No se pudieron cargar destinos");
        setReasignarDestino(null);
      })
      .finally(() => setCargandoDestinosReasign(false));
  };

  const salaDestinoReasignSeleccionada = destinosReasignacion?.salas.find(
    (s) => s.sala_id === (salaDestinoReasignId === "" ? -1 : salaDestinoReasignId),
  );

  const ventanillasDestinoReasign = salaDestinoReasignSeleccionada?.ventanillas ?? [];

  const submitReasignarVentanillaPiso = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!reasignarDestino || salaDestinoReasignId === "") return;
    const ventanillaId =
      ventanillaDestinoReasignKey === "" || ventanillaDestinoReasignKey === "cola"
        ? null
        : Number(ventanillaDestinoReasignKey);
    const salaNombre =
      salaDestinoReasignSeleccionada?.sala_nombre ?? `sala ${salaDestinoReasignId}`;
    const ventLabel =
      ventanillaId != null
        ? formatVentanillaLabel(
            ventanillasDestinoReasign.find((v) => v.id === ventanillaId)?.numero ?? ventanillaId,
          )
        : "General (cualquier ventanilla de la sala)";
    setGuardandoReasignDestino(true);
    try {
      await api.digiturno.reasignarTurno(token, reasignarDestino.id, {
        sala_destino_id: Number(salaDestinoReasignId),
        ventanilla_destino_id: ventanillaId,
      });
      toast.success(
        `Ficha ${reasignarDestino.codigo_ficha} reasignada a ${salaNombre} · ${ventLabel}.`,
      );
      setReasignarDestino(null);
      if (isFichasOpen) await fetchFichasHoy();
      else {
        setNeedsRefresh(true);
        void refreshFichasBadgeOnly();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al reasignar");
    } finally {
      setGuardandoReasignDestino(false);
    }
  };

  const toggleFichasOpen = () => {
    setIsFichasOpen((prev) => !prev);
  };

  const onRefreshFichas = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    void refreshFichasBadgeOnly();
    if (isFichasOpen) void fetchFichasHoy();
    else setNeedsRefresh(true);
  };

  if (!isConfigured) {
    const canSave = draftSedeId !== "" && !savingSede;

    return (
      <div className="flex min-h-screen flex-col bg-slate-50">
        <header className="border-b border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
            <BrandLogo className="h-9 w-auto" />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {username && <span className="text-slate-600">{username}</span>}
              {rol === "ADMIN" && (
                <Link to="/admin" className="rounded-xl border border-gray-200 px-3 py-2 text-rose-600 hover:bg-rose-50">
                  ← Volver a Admin
                </Link>
              )}
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="rounded-xl border border-gray-200 px-3 py-2 hover:bg-slate-50"
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        </header>

        <div className="flex flex-1 flex-col items-center justify-center px-4 py-8">
          <div className="my-auto w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
            <h1 className="text-xl font-semibold text-slate-900">Configuración · Recepción</h1>
            <p className="mt-2 text-sm text-slate-500">
              Selecciona la sede donde atiendes en recepción general. La sala o piso destino se asigna por
              paciente al emitir cada ficha.
            </p>

            {sinAccesosActivos ? (
              <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                No tienes sedes ni pisos/salas activos asignados. Contacta al administrador.
              </p>
            ) : (
              <label className="mt-6 block text-sm font-medium text-slate-700">
                1. Sede
                <CustomSelect
                  className="mt-1"
                  value={draftSedeId}
                  placeholder="Selecciona una sede..."
                  options={[
                    { value: "", label: "Selecciona una sede..." },
                    ...sedesSetup.map((s) => ({ value: s.id, label: s.nombre })),
                  ]}
                  onChange={(v) => setDraftSedeId(v === "" ? "" : Number(v))}
                />
              </label>
            )}

            <button
              type="button"
              disabled={!canSave || sinAccesosActivos}
              onClick={() => void conectarRecepcion()}
              className="mt-6 w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {savingSede ? "Conectando…" : "Continuar a Recepción"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-gray-200 bg-white px-4 py-3 shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-9 w-auto" />
            <div>
              <p className="text-sm font-semibold text-slate-800">Recepción · Digiturno</p>
              {cfg && (
                <p className="text-xs font-medium text-emerald-700">
                  {cfg.sedeNombre} · Recepción general
                </p>
              )}
              <p className="text-xs text-slate-500">{username}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <InteractiveGuideSwitch steps={guideSteps} />
            <button
              type="button"
              data-tour="recepcion-cambiar-sede"
              onClick={() => void handleCambiarSede()}
              className="rounded-xl border border-gray-200 px-3 py-2 hover:border-rose-200 hover:text-rose-600"
            >
              Cambiar sede
            </button>
            {rol === "ADMIN" && (
              <Link to="/admin" className="rounded-xl border border-gray-200 px-3 py-2 text-rose-600 hover:bg-rose-50">
                ← Volver a Admin
              </Link>
            )}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded-xl border border-gray-200 px-3 py-2 hover:bg-slate-50"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      {cfg && (
        <div className="mx-auto flex max-w-7xl flex-col gap-6 p-4">
          <section
            data-tour="recepcion-card-emision"
            className="relative w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            {generandoFicha ? (
              <div
                aria-live="polite"
                className="absolute inset-0 z-20 flex select-none flex-col items-center justify-center gap-2 rounded-2xl bg-white/80 backdrop-blur-[1px]"
              >
                <AdminLoader
                  mensaje="Generando ficha..."
                  subtitulo=""
                  variant="compact"
                  className="min-h-0 py-4"
                />
              </div>
            ) : null}
            <h2 className="text-lg font-semibold text-slate-800">Emisión de ficha</h2>
            <form className="mt-5 space-y-5" onSubmit={generarFicha}>
              <div data-tour="recepcion-prioridad">
                <FieldBlock label="Prioridad">
                  <div className="mt-2 flex flex-wrap gap-2">
                  {(Array.isArray(prioridades) ? prioridades : []).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPrioridadId(p.id);
                        setConTiempoLimite(false);
                      }}
                      className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                        prioridadId === p.id
                          ? "border-rose-400 bg-rose-50 font-medium text-rose-700"
                          : "border-gray-200 text-slate-700 hover:border-rose-200"
                      }`}
                    >
                      {p.nombre}
                    </button>
                  ))}
                  </div>
                  {prioridadSeleccionada && !esSoloTiempoLimite ? (
                    <div className="mt-3 flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800">
                          ¿Con Tiempo límite? (Doble prioridad)
                        </p>
                        <p className="text-xs text-slate-500">
                          Tiempo límite adicional sobre la prioridad elegida
                        </p>
                      </div>
                      <label className="flex shrink-0 cursor-pointer items-center gap-3">
                        <span
                          className={`text-xs font-semibold ${conTiempoLimite ? "text-slate-400" : "text-slate-700"}`}
                        >
                          No
                        </span>
                        <span className="relative inline-flex h-7 w-12 shrink-0">
                          <input
                            type="checkbox"
                            className="peer sr-only"
                            checked={conTiempoLimite}
                            onChange={(e) => setConTiempoLimite(e.target.checked)}
                            aria-label="¿Con tiempo límite?"
                          />
                          <span className="absolute inset-0 rounded-full bg-slate-300 transition peer-checked:bg-amber-500 peer-focus-visible:ring-2 peer-focus-visible:ring-amber-300" />
                          <span className="absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
                        </span>
                        <span
                          className={`text-xs font-semibold ${conTiempoLimite ? "text-amber-700" : "text-slate-400"}`}
                        >
                          Sí
                        </span>
                      </label>
                    </div>
                  ) : null}
                  {conTiempoLimite && prioridadSeleccionada && !esSoloTiempoLimite ? (
                    <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
                      Doble prioridad: {etiquetaDoblePrioridad(prioridadSeleccionada.nombre)}
                    </p>
                  ) : null}
                  {prioridadResumenEmision && conTiempoLimite && !esSoloTiempoLimite ? (
                    <p className="mt-1 text-xs text-slate-500">
                      Prioridad asignada: {prioridadResumenEmision}
                    </p>
                  ) : null}
                </FieldBlock>
              </div>

              {sinAccesosActivos ? (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
                >
                  No tienes sedes ni pisos/salas activos asignados. Contacta al administrador para
                  configurar tus accesos.
                </div>
              ) : null}

              <label
                data-tour="recepcion-cedula"
                className="block text-sm font-medium text-slate-700"
              >
                <span className="inline-flex flex-wrap items-center gap-2">
                  Cédula del paciente
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                      pedirCedula
                        ? "bg-rose-100 text-rose-800"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {pedirCedula ? "Obligatoria" : "Opcional"}
                  </span>
                </span>
                <CedulaInput
                  value={cedula}
                  onChange={onCedulaChange}
                  loading={consultandoCedula}
                  onConsultar={() => void consultarCedula()}
                />
              </label>

              <div data-tour="recepcion-sala-destino">
                <FieldBlock label="Sala / Piso destino">
                  {salasSede.length === 0 ? (
                  <p className="mt-2 text-sm text-amber-700">
                    No hay salas activas en esta sede. Contacte al administrador.
                  </p>
                ) : (
                  <>
                    {salasSede.length > 8 ? (
                      <CustomSelect
                        className="mt-2"
                        value={salaDestinoId ?? ""}
                        placeholder="Buscar sala o piso..."
                        searchable
                        options={salasSede.map((s) => ({ value: s.id, label: s.nombre }))}
                        onChange={(v) => {
                          setSalaDestinoId(v === "" ? null : Number(v));
                          setLetraId(null);
                        }}
                      />
                    ) : null}
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {salasSede.map((s) => {
                        const selected = salaDestinoId === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setSalaDestinoId(s.id);
                              setLetraId(null);
                            }}
                            className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
                              selected
                                ? "border-rose-500 bg-rose-50/70 font-semibold text-rose-700"
                                : "border-slate-200 text-slate-700 hover:border-rose-200 hover:bg-rose-50/40"
                            }`}
                          >
                            <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                            <span className="min-w-0 flex-1 leading-snug">{s.nombre}</span>
                          </button>
                        );
                      })}
                    </div>
                    {salaDestinoId == null ? (
                      <p className="mt-2 text-xs text-amber-700">
                        Seleccione la sala o piso al que debe dirigirse el paciente.
                      </p>
                    ) : null}
                  </>
                  )}
                </FieldBlock>
              </div>

              <div data-tour="recepcion-eps-letra">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-700">EPS / Letra</span>
                  {salaDestinoId != null && letrasDisponibles.length > 8 && (
                    <div className="relative w-full max-w-xs">
                      <input
                        type="text"
                        autoComplete="off"
                        className="w-full rounded-lg border border-gray-200 py-1.5 pl-3 pr-9 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
                        placeholder="Filtrar EPS o letra…"
                        value={epsFiltro}
                        onChange={(e) => setEpsFiltro(e.target.value)}
                      />
                      {epsFiltro.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setEpsFiltro("")}
                          className="search-clear-btn"
                          aria-label="Limpiar búsqueda"
                        >
                          <X className="h-4 w-4" aria-hidden />
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {salaDestinoId == null ? (
                  <p className="mt-3 rounded-xl border border-amber-100 bg-amber-50/80 px-4 py-3 text-sm text-amber-900">
                    Selecciona primero una Sala / Piso destino arriba para ver las fichas/EPS habilitadas para
                    esa ubicación.
                  </p>
                ) : loadingLetrasSala ? (
                  <p className="mt-3 flex items-center gap-2 text-sm text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    Cargando EPS habilitadas para esta sala…
                  </p>
                ) : sinAsignacionSala || letrasDisponibles.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    Esta sala no tiene letras/EPS asignadas. Configúralas en Admin → Digiturno → Recepción →
                    Asignación de atención.
                  </p>
                ) : (
                  <>
                    <div className="mt-3 grid max-h-[340px] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                      {letrasFiltradas.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => setLetraId(l.id)}
                          className={`rounded-xl border px-3 py-3 text-left transition-colors ${
                            letraId === l.id
                              ? "border-rose-400 bg-rose-50"
                              : "border-gray-200 hover:border-rose-200"
                          }`}
                        >
                          <span className="text-xl font-black text-rose-600">{l.letra}</span>
                          <p className="truncate text-sm text-slate-600" title={l.nombre_eps}>
                            {l.nombre_eps}
                          </p>
                        </button>
                      ))}
                    </div>
                    {letrasFiltradas.length === 0 && epsFiltro.trim() && (
                      <p className="mt-2 text-sm text-slate-500">Ninguna EPS coincide con el filtro.</p>
                    )}
                  </>
                )}
              </div>

              <button
                type="submit"
                data-tour="recepcion-generar-ficha"
                disabled={generandoFicha}
                aria-disabled={!puedeGenerarFicha || generandoFicha}
                className={`w-full rounded-xl bg-[#E11D48] py-3.5 text-base font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50 ${
                  !puedeGenerarFicha && !generandoFicha ? "cursor-not-allowed opacity-50" : ""
                }`}
              >
                {generandoFicha ? (
                  <span className="inline-flex items-center justify-center gap-2">
                    <span
                      className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                      aria-hidden
                    />
                    <span>Generando ficha...</span>
                  </span>
                ) : (
                  "Generar ficha"
                )}
              </button>
            </form>
          </section>

          <section
            data-tour="recepcion-fichas-hoy"
            className="w-full overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm"
          >
            <button
              type="button"
              onClick={toggleFichasOpen}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50/80"
              aria-expanded={isFichasOpen}
            >
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-base font-bold text-slate-900 sm:text-lg">Fichas emitidas hoy</h2>
                <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-[#E11D48]">
                  Total hoy: {fichasLoading && isFichasOpen ? "…" : totalFichasHoy}
                </span>
                <span className="hidden text-xs text-slate-500 sm:inline">{formatHoyCorto(fechaOperativa)}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onRefreshFichas}
                  disabled={fichasLoading}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  title="Actualizar fichas"
                  aria-label="Actualizar fichas"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${fichasLoading ? "animate-spin" : ""}`}
                    aria-hidden
                  />
                </button>
                <ChevronDown
                  className={`h-5 w-5 shrink-0 text-slate-500 transition-transform duration-200 ${
                    isFichasOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden
                />
              </div>
            </button>

            <AnimatePresence initial={false}>
              {isFichasOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25, ease: "easeInOut" }}
                  className="overflow-hidden border-t border-slate-100"
                >
                  <div className="p-6">
                    {fichasLoading && turnos.length === 0 ? (
                      <div className="flex flex-col items-center gap-3 py-10 text-sm text-slate-600">
                        <Loader2 className="h-8 w-8 animate-spin text-rose-600" aria-hidden />
                        Cargando fichas emitidas hoy…
                      </div>
                    ) : (
                      <>
                        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
                          <div className="relative sm:min-w-[220px]">
                            <input
                              type="text"
                              autoComplete="off"
                              className={`${inputClass} w-full pr-9`}
                              placeholder="Buscar cédula, nombre o ficha"
                              value={busqueda}
                              onChange={(e) => setBusqueda(e.target.value)}
                            />
                            {busqueda.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setBusqueda("")}
                                className="search-clear-btn"
                                aria-label="Limpiar búsqueda"
                              >
                                <X className="h-4 w-4" aria-hidden />
                              </button>
                            )}
                          </div>
                          <CustomSelect
                            className="sm:min-w-[180px]"
                            value={estadoFiltro}
                            placeholder="Todos los estados"
                            aria-label="Filtrar por estado"
                            options={[
                              { value: "", label: "Todos los estados" },
                              { value: "EN_ESPERA_FACTURACION", label: "En espera facturación" },
                              { value: "LLAMADO_FACTURACION", label: "Llamado" },
                              { value: "FINALIZADO", label: "Finalizado" },
                            ]}
                            onChange={(v) => setEstadoFiltro(String(v))}
                          />
                        </div>

                        {turnos.length === 0 && !fichasLoading ? (
                          <p className="py-8 text-center text-sm text-slate-500">
                            No hay fichas emitidas para hoy
                          </p>
                        ) : (
                          <>
                            <div className="overflow-x-auto rounded-xl border border-gray-100">
                              <table className="min-w-full text-sm">
                                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                                  <tr>
                                    <th className="whitespace-nowrap px-4 py-3">Ficha</th>
                                    <th className="whitespace-nowrap px-4 py-3">Paciente / cédula</th>
                                    <th className="whitespace-nowrap px-4 py-3">Sala / Piso</th>
                                    <th className="whitespace-nowrap px-4 py-3">EPS</th>
                                    <th className="whitespace-nowrap px-4 py-3">Prioridad</th>
                                    <th className="whitespace-nowrap px-4 py-3">Ventanilla</th>
                                    <th className="whitespace-nowrap px-4 py-3">Hora</th>
                                    <th className="whitespace-nowrap px-4 py-3">Estado</th>
                                    <th className="whitespace-nowrap px-4 py-3">Acciones</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                  {fichasPaginadas.length === 0 ? (
                                    <tr>
                                      <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                                        Ningún resultado con los filtros actuales.
                                      </td>
                                    </tr>
                                  ) : (
                                    fichasPaginadas.map((t) => {
                                      const ventanillaLabel = etiquetaVentanillaFicha(t);
                                      return (
                                      <tr key={t.id} className="hover:bg-slate-50/80">
                                        <td className="whitespace-nowrap px-4 py-3 font-bold text-rose-600">
                                          {t.codigo_ficha}
                                        </td>
                                        <td className="px-4 py-3">
                                          <h4 className="font-medium text-slate-800">{t.paciente_nombre ?? "—"}</h4>
                                          <div className="text-xs text-slate-500">
                                            {etiquetaCedulaFicha(t.paciente_cedula)}
                                          </div>
                                        </td>
                                        <td className="px-4 py-3">
                                          <span className="inline-flex max-w-[12rem] rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                                            {t.sala_nombre?.trim() || salaNombreById.get(t.sala_id) || "—"}
                                          </span>
                                        </td>
                                        <td className="px-4 py-3 text-slate-700">{t.nombre_eps}</td>
                                        <td className="px-4 py-3">
                                          <PrioridadTurnoBadge turno={t} />
                                        </td>
                                        <td className="px-4 py-3">
                                          {ventanillaLabel ? (
                                            <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                                              {ventanillaLabel}
                                            </span>
                                          ) : (
                                            <span className="text-slate-400">—</span>
                                          )}
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3">
                                          {formatDigiturnoTimeBogota(t.fecha_recepcion)}
                                        </td>
                                        <td className="px-4 py-3 text-xs text-slate-600">{t.estado}</td>
                                        <td className="px-4 py-3">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <button
                                              type="button"
                                              title="Reimprimir ticket"
                                              aria-label={`Reimprimir ticket ${t.codigo_ficha}`}
                                              className="rounded-lg border border-gray-200 p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                                              onClick={() => imprimirTicketTurno(t)}
                                            >
                                              <Printer className="h-4 w-4" aria-hidden />
                                            </button>
                                            <button
                                              type="button"
                                              className="text-xs font-medium text-rose-600 hover:underline"
                                              onClick={() => {
                                                setReasignar(t);
                                                setNuevaLetra(t.letra_id);
                                                setNuevaPrioridad(t.prioridad_id);
                                              }}
                                            >
                                              Reasignar letra
                                            </button>
                                            {puedeReasignarVentanillaPiso(t) ? (
                                              <button
                                                type="button"
                                                className="text-xs font-medium text-indigo-700 hover:underline"
                                                onClick={() => abrirReasignarVentanillaPiso(t)}
                                              >
                                                Reasignar ventanilla / piso
                                              </button>
                                            ) : null}
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>

                            {turnos.length > 0 && (
                              <div className="mt-4 flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                                <p className="text-sm text-slate-600">
                                  Mostrando {rangeStart}–{rangeEnd} de {turnos.length} fichas
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={pageSafe <= 1}
                                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm disabled:opacity-40"
                                  >
                                    Anterior
                                  </button>
                                  <span className="text-sm text-slate-600">
                                    Página {pageSafe} de {totalPages}
                                  </span>
                                  {Array.from({ length: totalPages }, (_, i) => i + 1)
                                    .filter(
                                      (n) => n === 1 || n === totalPages || Math.abs(n - pageSafe) <= 1,
                                    )
                                    .map((n, idx, arr) => (
                                      <span key={n} className="flex items-center gap-1">
                                        {idx > 0 && arr[idx - 1] !== n - 1 && (
                                          <span className="px-1 text-slate-400">…</span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => setCurrentPage(n)}
                                          className={`min-w-[2rem] rounded-lg border px-2 py-1 text-sm ${
                                            n === pageSafe
                                              ? "border-rose-400 bg-rose-50 text-rose-700"
                                              : "border-gray-200"
                                          }`}
                                        >
                                          {n}
                                        </button>
                                      </span>
                                    ))}
                                  <button
                                    type="button"
                                    disabled={pageSafe >= totalPages}
                                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm disabled:opacity-40"
                                  >
                                    Siguiente
                                  </button>
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>
      )}

      {consultaCncit?.encontrado && (
        <CncitPacienteModal data={consultaCncit} onClose={() => setConsultaCncit(null)} />
      )}

      <Modal open={!!ticket} title="Ficha generada" onClose={() => setTicket(null)} onSubmit={(e) => { e.preventDefault(); setTicket(null); }} submitLabel="Listo">
        {ticket && (
          <div className="text-center">
            <p className="text-sm text-slate-500">Su turno</p>
            <p className="text-5xl font-black text-rose-600">{ticket.codigo_ficha}</p>
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <p className="font-semibold text-slate-800">{cfg?.sedeNombre ?? "—"}</p>
              <p className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Sala / Piso destino
              </p>
              <p className="mt-0.5 font-medium text-rose-700">
                {ticket.sala_nombre?.trim() || salaNombreById.get(ticket.sala_id) || "—"}
              </p>
            </div>
            <p className="mt-3 font-medium text-slate-800">{ticket.nombre_eps ?? "—"}</p>
            <p className="text-sm text-slate-500">{etiquetaPrioridadTurno(ticket)}</p>
            <button
              type="button"
              className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-sm hover:border-rose-200 hover:bg-rose-50"
              onClick={() => imprimirTicketTurno(ticket)}
            >
              <Printer className="h-4 w-4 text-rose-600" aria-hidden />
              Imprimir ticket
            </button>
          </div>
        )}
      </Modal>

      <Modal
        open={!!reasignarDestino}
        title="Reasignar ventanilla / piso"
        onClose={() => {
          if (guardandoReasignDestino) return;
          setReasignarDestino(null);
        }}
        onSubmit={submitReasignarVentanillaPiso}
        submitLabel="Confirmar reasignación"
        saving={guardandoReasignDestino}
        savingLabel="Reasignando…"
      >
        {reasignarDestino ? (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
            Ficha{" "}
            <span className="font-semibold text-rose-600">{reasignarDestino.codigo_ficha}</span>
            {" · "}
            CC {etiquetaCedulaFicha(reasignarDestino.paciente_cedula)}
            {" · "}
            Sala actual:{" "}
            <span className="font-medium">
              {reasignarDestino.sala_nombre?.trim() ||
                salaNombreById.get(reasignarDestino.sala_id) ||
                "—"}
            </span>
          </p>
        ) : null}
        {cargandoDestinosReasign ? (
          <p className="text-sm text-slate-500">Cargando pisos y ventanillas…</p>
        ) : (
          <>
            <label className="block text-sm text-slate-600">
              Sala / Piso destino
              <CustomSelect
                className="mt-1"
                value={salaDestinoReasignId}
                searchable
                options={(destinosReasignacion?.salas ?? []).map((s) => ({
                  value: s.sala_id,
                  label: s.sala_nombre,
                }))}
                onChange={(v) => {
                  setSalaDestinoReasignId(Number(v));
                  setVentanillaDestinoReasignKey("");
                }}
              />
            </label>
            <label className="mt-3 block text-sm text-slate-600">
              Ventanilla destino
              <CustomSelect
                className="mt-1"
                value={ventanillaDestinoReasignKey}
                searchable
                options={[
                  {
                    value: "cola",
                    label: "General (cualquier ventanilla de la sala)",
                  },
                  ...ventanillasDestinoReasign.map((v) => ({
                    value: String(v.id),
                    label: formatVentanillaLabel(v.numero),
                  })),
                ]}
                onChange={(v) => setVentanillaDestinoReasignKey(String(v))}
              />
            </label>
          </>
        )}
      </Modal>

      <Modal open={!!reasignar} title="Reasignar EPS / Prioridad" onClose={() => setReasignar(null)} onSubmit={submitReasignar} submitLabel="Guardar">
        <label className="text-sm text-slate-600">
          Nueva letra / EPS
          <CustomSelect
            className="mt-1"
            value={nuevaLetra}
            searchable
            options={letrasCatalogo.map((l) => ({
              value: l.id,
              label: `${l.letra} — ${l.nombre_eps}`,
            }))}
            onChange={(v) => setNuevaLetra(Number(v))}
          />
        </label>
        <label className="text-sm text-slate-600">
          Prioridad
          <CustomSelect
            className="mt-1"
            value={nuevaPrioridad}
            options={prioridades.map((p) => ({ value: p.id, label: p.nombre }))}
            onChange={(v) => setNuevaPrioridad(v === "" ? "" : Number(v))}
          />
        </label>
      </Modal>

    </div>
  );
}

function FieldBlock({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
    </div>
  );
}

function CedulaInput({
  value,
  onChange,
  onConsultar,
  loading,
}: {
  value: string;
  onChange: (v: string) => void;
  onConsultar: () => void;
  loading?: boolean;
}) {
  return (
    <div className="mt-1 flex gap-2">
      <input
        className={`${inputClass} text-lg font-semibold`}
        value={value}
        inputMode="numeric"
        autoComplete="off"
        disabled={loading}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), onConsultar())}
      />
      <button
        type="button"
        disabled={loading || !value.trim()}
        onClick={onConsultar}
        className="shrink-0 rounded-xl bg-slate-800 px-4 py-2 text-white hover:bg-slate-900 disabled:opacity-50"
      >
        {loading ? "Consultando…" : "Consultar"}
      </button>
    </div>
  );
}
