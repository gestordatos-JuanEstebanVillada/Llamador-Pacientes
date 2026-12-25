import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Stethoscope } from "lucide-react";
import { Navigate, useNavigate } from "react-router-dom";

import { BrandLogo } from "../../components/BrandLogo";
import { CustomSelect } from "../../components/ui/CustomSelect";
import {
  loadPantallaConfig,
  loadPantallaModoLocal,
  savePantallaConfig,
  savePantallaModoLocal,
  type PantallaStoredConfig,
} from "../../constants/storage";
import { useAuth } from "../../context/AuthContext";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";
import { api } from "../../lib/api";
import {
  useCallExpiry,
  useSalaWebSocket,
  type PantallaVideoPresenceMessage,
} from "../../hooks/useScreenWebSocket";
import { buildCanonicalCallKey } from "../../lib/incomingCallDedup";
import {
  cancelPatientSpeech,
  enqueueDigiturnoChimeAsync,
  initScreenSpeechVoices,
  logSpanishVoiceDiagnostics,
  playDingDongAsync,
  resumeAudioContext,
  sleep,
  speakPatientCallAsync,
} from "../../lib/screenAudio";
import { medicalCallAudioKey } from "../../lib/medicalCallAudioKey";
import { DigiturnoFloatingCard } from "../../components/pantalla/DigiturnoFloatingCard";
import {
  DIGITURNO_SPOTLIGHT_MS,
  DigiturnoCallingTicket,
  DigiturnoTicketSpotlight,
  type DigiturnoSpotlightTurno,
} from "../../components/pantalla/DigiturnoTicketSpotlight";
import { PantallaInstitutionalPlayer } from "../../components/pantalla/PantallaInstitutionalPlayer";
import { DigiturnoTvPanel, isDigiturnoLlamadoActivo } from "../../components/pantalla/DigiturnoTvPanel";
import { digiturnoLlamadoEventKey } from "../../lib/digiturnoLlamadoKey";
import type {
  CurrentCall,
  DigiturnoLlamadoEvent,
  ModoVisualizacion,
  LlamadoMedicoHistorial,
  PantallaDigiturnoEstado,
  PantallaVideoConfig,
  PatientCallEvent,
  ScreenWsMessage,
} from "../../types";

const DEFAULT_PANTALLA_VIDEO_CONFIG: PantallaVideoConfig = {
  tipo: "default",
  url: "",
  youtube_id: "",
  nombre_archivo: "",
  actualizado_en: "",
};

const QUEUE_ITEM_DISPLAY_MS = 5_000;
const PATIENT_FADE = { duration: 0.2, ease: "easeOut" as const };
function eventToCall(ev: PatientCallEvent): CurrentCall {
  return {
    call_id: ev.call_id,
    paciente_nombre: ev.paciente_nombre,
    consultorio_numero: ev.consultorio_numero,
    sala_nombre: ev.sala_nombre,
    sede_nombre: ev.sede_nombre,
    fecha_llamada: ev.fecha_llamada,
    fecha_expiracion: ev.fecha_expiracion,
    ttl_seconds: 120,
  };
}

type HistoryEntry = {
  paciente_nombre: string;
  consultorio_numero: string;
  call_id: number | null;
  canonicalKey: string;
  registeredAtMs: number;
};

function coerceLlamadoMedicoHistorial(
  raw: LlamadoMedicoHistorial | PatientCallEvent | Record<string, unknown>,
): LlamadoMedicoHistorial | null {
  const r = raw as Record<string, unknown>;
  const paciente_nombre = String(
    r.paciente_nombre ?? r.nombre_paciente ?? r.paciente ?? r.nombre ?? "",
  ).trim();
  if (!paciente_nombre) return null;
  const consultorio_numero = String(r.consultorio_numero ?? r.consultorio ?? "").trim();
  const call_id = Number(r.call_id ?? r.id ?? 0);
  return {
    call_id: Number.isFinite(call_id) ? call_id : 0,
    paciente_nombre,
    consultorio_numero,
    sala_nombre: String(r.sala_nombre ?? ""),
    sede_nombre: String(r.sede_nombre ?? ""),
    fecha_llamada: String(r.fecha_llamada ?? r.hora_llamado ?? ""),
    fecha_expiracion: String(r.fecha_expiracion ?? ""),
  };
}

function historyEntriesFromLlamados(
  items: LlamadoMedicoHistorial[],
  salaId: number,
): HistoryEntry[] {
  const sorted = [...items].sort(
    (a, b) => Date.parse(b.fecha_llamada) - Date.parse(a.fecha_llamada),
  );
  return sorted
    .map((raw) => {
      const registeredAtMs = Date.parse(raw.fecha_llamada);
      return {
        paciente_nombre: raw.paciente_nombre,
        consultorio_numero: raw.consultorio_numero,
        call_id: raw.call_id > 0 ? raw.call_id : null,
        canonicalKey: buildCanonicalCallKey(salaId, raw.consultorio_numero, raw.paciente_nombre),
        registeredAtMs: Number.isFinite(registeredAtMs) ? registeredAtMs : Date.now(),
      };
    })
    .slice(0, WAITING_HISTORY_BUFFER);
}

const WAITING_HISTORY_DISPLAY = 3;
const WAITING_HISTORY_BUFFER = 30;
const SOLO_LIST_MIN_ROWS = 3;
const SOLO_DIGITURNO_LIST_ROW_FALLBACK_PX = 60;
const BOGOTA_TZ = "America/Bogota";

function WaitingClock({ className = "" }: { className?: string }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <p className={`font-light tabular-nums ${className}`}>
      {now.toLocaleTimeString("es-CO", {
        timeZone: BOGOTA_TZ,
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })}
    </p>
  );
}

const TV_CARD = "rounded-2xl border border-slate-200/80 bg-white shadow-sm";
const TV_CARD_PAD_DIGITURNO_AMBOS = "p-2 sm:p-2.5 lg:p-3 xl:p-3.5 2xl:p-4";
const TV_CARD_PAD_SOLO = "p-2.5 sm:p-3 lg:p-5 xl:p-6 2xl:p-7";
const TV_CARD_PAD_SOLO_DIGITURNO = "p-3 sm:p-4 lg:p-4 xl:p-4";
const CONTENT_WIDTH = "w-full max-w-6xl xl:max-w-7xl 2xl:max-w-screen-2xl mx-auto";

function PacienteLlamadoTypography({ currentCall }: { currentCall: CurrentCall }) {
  const nombre = currentCall.paciente_nombre.toUpperCase();

  return (
    <>
      <span className="text-xs font-bold uppercase tracking-widest text-rose-600 sm:text-sm 2xl:text-base">
        PACIENTE LLAMADO
      </span>
      <h1 className="my-3 break-words text-3xl font-black uppercase leading-tight tracking-tight text-slate-900 sm:text-4xl md:text-5xl lg:text-6xl 2xl:text-7xl">
        {nombre}
      </h1>
      <p className="mt-1 text-xl font-medium text-slate-600 sm:text-2xl md:text-3xl lg:text-4xl 2xl:text-5xl">
        Consultorio{" "}
        <span className="font-extrabold text-rose-600">{currentCall.consultorio_numero}</span>
      </p>
    </>
  );
}

function MedicoCallingScene({
  visualMode,
  currentCall,
  digiturnoEstado,
  llamadoDigiturnoActivo,
}: {
  visualMode: ModoVisualizacion;
  currentCall: CurrentCall;
  digiturnoEstado: PantallaDigiturnoEstado | null;
  llamadoDigiturnoActivo: DigiturnoSpotlightTurno | null;
}) {
  const isAmbos = visualMode === "AMBOS";

  if (isAmbos) {
    return (
      <div className="relative flex min-h-0 w-full flex-1 flex-col items-center justify-center px-4 sm:px-6 lg:px-8">
        <motion.div
          key={currentCall.call_id}
          className="mx-auto flex w-full max-w-3xl flex-col items-center justify-center px-2 text-center sm:px-4 lg:max-w-4xl lg:pr-72 xl:pr-64 2xl:pr-80"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={PATIENT_FADE}
        >
          <PacienteLlamadoTypography currentCall={currentCall} />
        </motion.div>

        <aside className="z-20 mt-6 flex w-full max-w-sm flex-col gap-3 sm:gap-4 lg:absolute lg:right-6 lg:top-4 lg:mt-0 lg:max-w-xs xl:max-w-sm">
          <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-md">
            <DigiturnoFloatingCard estado={digiturnoEstado} sidebarCompact sidebarPanel />
          </div>
          <AnimatePresence mode="popLayout">
            {llamadoDigiturnoActivo ? (
              <motion.div
                key={llamadoDigiturnoActivo.eventKey}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={PATIENT_FADE}
              >
                <DigiturnoCallingTicket turno={llamadoDigiturnoActivo} variant="sidebar" />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </aside>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-1 items-center justify-center overflow-hidden px-6">
      <motion.div
        key={currentCall.call_id}
        className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center px-4 text-center"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={PATIENT_FADE}
      >
        <PacienteLlamadoTypography currentCall={currentCall} />
      </motion.div>
    </div>
  );
}

function CentralStatusHeader({
  sedeSala,
  llamandoAhora,
}: {
  sedeSala: string;
  llamandoAhora: boolean;
}) {
  return (
    <div className="flex shrink-0 flex-col items-center gap-0.5 text-center lg:gap-1 2xl:gap-2">
      <p
        className={`text-[11px] font-bold uppercase tracking-widest text-rose-600 sm:text-xs lg:text-sm 2xl:text-base ${
          llamandoAhora ? "animate-pulse" : ""
        }`}
      >
        {llamandoAhora ? "LLAMANDO AHORA" : "EN ESPERA"}
      </p>
      <p className="text-[11px] font-medium leading-snug text-slate-600 sm:text-xs lg:text-sm md:text-base 2xl:text-xl">
        {sedeSala}
      </p>
      <WaitingClock className="text-2xl font-light leading-none tracking-tight text-slate-800 sm:text-3xl lg:text-5xl xl:text-5xl 2xl:text-6xl" />
    </div>
  );
}

function MedicoLivePanel({
  history,
  currentCall,
  isCalling,
  className = "",
  embedded = false,
  compact = false,
  maxVisible = WAITING_HISTORY_DISPLAY,
  title = "Llamador pacientes",
  listContainerRef,
  dynamicFill = false,
  largeSoloLlamadorLayout = false,
}: {
  history: HistoryEntry[];
  currentCall: CurrentCall | null;
  isCalling: boolean;
  className?: string;
  embedded?: boolean;
  compact?: boolean;
  maxVisible?: number;
  title?: string;
  listContainerRef?: RefObject<HTMLDivElement>;
  dynamicFill?: boolean;
  largeSoloLlamadorLayout?: boolean;
}) {
  const tvSoloLlamador = largeSoloLlamadorLayout && embedded;
  const visible = tvSoloLlamador
    ? history.slice(0, 3)
    : history.slice(0, Math.min(maxVisible, WAITING_HISTORY_BUFFER));
  const useCompact = embedded && compact && !tvSoloLlamador;

  const titleClass = useCompact
    ? "text-sm font-bold text-slate-800 sm:text-base lg:text-base xl:text-lg 2xl:text-xl"
    : "text-base font-bold text-slate-800 sm:text-lg";
  const nameClass = useCompact
    ? "min-w-0 flex-1 truncate text-xs font-bold capitalize leading-tight text-slate-800 sm:text-sm lg:text-sm xl:text-base 2xl:text-lg"
    : "min-w-0 flex-1 truncate text-base font-bold capitalize text-slate-800";
  const consultorioClass = useCompact
    ? "shrink-0 text-xs font-bold leading-tight text-rose-600 sm:text-sm lg:text-sm xl:text-base 2xl:text-lg"
    : "shrink-0 text-xl font-black tabular-nums text-rose-600";
  const rowClass = dynamicFill
    ? "flex items-center justify-between gap-2 py-1.5 sm:py-2 2xl:py-2.5"
    : useCompact
      ? "flex items-center justify-between gap-2 py-1 sm:py-1.5 2xl:py-2"
      : "flex items-center justify-between gap-3 py-1.5 sm:py-2";
  const listOverflow = dynamicFill ? "overflow-hidden" : "overflow-y-auto";

  const body = (
    <>
      <div
        className={
          useCompact
            ? "mb-1.5 flex shrink-0 items-center gap-2 sm:mb-2"
            : "flex shrink-0 items-center gap-2"
        }
      >
        <Stethoscope
          className={`shrink-0 text-rose-600 ${useCompact ? "h-4 w-4" : "h-4 w-4"}`}
          aria-hidden
        />
        <h2 className={titleClass}>{title}</h2>
      </div>

      {isCalling && currentCall ? (
        <div className="mb-2 shrink-0 rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-2.5 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-rose-600">Paciente llamado</p>
          <p className="mt-1 line-clamp-2 text-lg font-black capitalize text-slate-900 sm:text-xl">
            {currentCall.paciente_nombre}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Consultorio{" "}
            <span className="text-xl font-black text-rose-600 sm:text-2xl">{currentCall.consultorio_numero}</span>
          </p>
        </div>
      ) : null}

      {visible.length === 0 && !isCalling ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
          <p className="text-center text-xs text-slate-400 sm:text-sm 2xl:text-lg">
            Sin llamados recientes en esta sesión.
          </p>
        </div>
      ) : visible.length === 0 ? null : tvSoloLlamador ? (
        <div
          ref={listContainerRef}
          className="flex min-h-0 flex-1 flex-col justify-between gap-3"
        >
          <ul className="grid min-h-0 flex-1 grid-rows-3 gap-3">
            {visible.map((item, idx) => (
              <li
                key={item.canonicalKey || `${item.paciente_nombre}-${item.consultorio_numero}-${idx}`}
                data-call-row
                className={`flex min-h-0 items-center justify-between gap-4 rounded-2xl px-4 py-3 sm:px-5 sm:py-3 ${
                  idx === 0
                    ? "border border-rose-200 bg-rose-50/80"
                    : "border border-slate-200/80 bg-slate-50/90"
                }`}
              >
                <span className="min-w-0 flex-1 text-xl font-extrabold uppercase leading-snug tracking-tight text-slate-900 line-clamp-2 sm:text-2xl lg:text-3xl xl:text-[2.1rem]">
                  {item.paciente_nombre}
                </span>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 sm:text-sm">
                    Consultorio
                  </p>
                  <p className="text-3xl font-black tabular-nums leading-none text-[#e11d48] sm:text-4xl lg:text-5xl xl:text-[3.25rem]">
                    {item.consultorio_numero}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div
          ref={listContainerRef}
          className={`flex min-h-0 flex-1 flex-col justify-start ${listOverflow}`}
        >
          <ul className="min-h-0 divide-y divide-slate-100">
            {visible.map((item, idx) => (
              <li
                key={item.canonicalKey || `${item.paciente_nombre}-${item.consultorio_numero}-${idx}`}
                data-call-row
                className={rowClass}
              >
                <span className={nameClass}>{item.paciente_nombre}</span>
                <span className={consultorioClass}>{item.consultorio_numero}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div className={`flex min-h-0 flex-1 flex-col ${className}`}>{body}</div>;
  }

  return (
    <div className={`flex min-h-0 flex-col overflow-hidden px-6 py-4 ${TV_CARD} ${className}`}>
      {body}
    </div>
  );
}

function PantallaViewInner({
  cfg,
  token,
  usuarioId,
  username,
  visualMode,
  pantallaIdentificador,
  onVisualModeChange,
}: {
  cfg: PantallaStoredConfig;
  token: string;
  usuarioId: number;
  username: string;
  visualMode: ModoVisualizacion;
  pantallaIdentificador: string;
  onVisualModeChange: (mode: ModoVisualizacion) => void;
}) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [digiturnoEstado, setDigiturnoEstado] = useState<PantallaDigiturnoEstado | null>(null);
  const [videoConfig, setVideoConfig] = useState<PantallaVideoConfig>(DEFAULT_PANTALLA_VIDEO_CONFIG);
  const digiturnoChimePendingKeysRef = useRef<Set<string>>(new Set());
  const [mode, setMode] = useState<"waiting" | "calling">("waiting");
  const [currentCall, setCurrentCall] = useState<CurrentCall | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [queueSize, setQueueSize] = useState(0);
  const [clearingQueue, setClearingQueue] = useState(false);

  const sessionOpenedAtRef = useRef(Date.now());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const queueRef = useRef<PatientCallEvent[]>([]);
  const processingRef = useRef(false);
  const processorRunIdRef = useRef(0);
  const processorChainRef = useRef<Promise<void> | null>(null);
  /** IDs de llamada ya conocidos (hidratación / eco WS); no bloquea reordenar la lista visual. */
  const seenCallIdsRef = useRef<Set<string | number>>(new Set());
  /** Claves de audio `${call_id}-${fecha}` para no repetir TTS en F5 o eco WS. */
  const spokenAudioKeysRef = useRef<Set<string>>(new Set());
  const lastSpokenCallKeyRef = useRef<string | null>(null);
  const speechSessionIdRef = useRef(0);
  const [audioNeedsUnlock, setAudioNeedsUnlock] = useState(false);
  const displayingCallIdRef = useRef<number | null>(null);
  const historyDisplayTimerRef = useRef<number | null>(null);
  const lastDigiturnoChimeKeyRef = useRef<string | null>(null);
  const digiturnoSeenTurnoIdsRef = useRef<Set<number>>(new Set());
  const spotlightTimerRef = useRef<number | null>(null);
  const [digiturnoSpotlight, setDigiturnoSpotlight] = useState<DigiturnoSpotlightTurno | null>(null);
  const soloListContainerRef = useRef<HTMLDivElement | null>(null);
  const [maxSoloRows, setMaxSoloRows] = useState(8);

  useEffect(() => {
    initScreenSpeechVoices();
    void logSpanishVoiceDiagnostics();
  }, []);

  useEffect(() => {
    if (visualMode === "DIGITURNO") {
      setMaxSoloRows(8);
    }
  }, [visualMode]);

  const ultimosDigiturnoCount = digiturnoEstado?.ultimos_llamados?.length ?? 0;

  const remeasureSoloRows = useCallback(() => {
    if (visualMode !== "DIGITURNO") return;
    const el = soloListContainerRef.current;
    if (!el || el.clientHeight <= 0) return;
    const firstRow = el.querySelector("[data-call-row]");
    const rowHeight =
      firstRow instanceof HTMLElement && firstRow.offsetHeight > 0
        ? firstRow.offsetHeight
        : SOLO_DIGITURNO_LIST_ROW_FALLBACK_PX;
    const fittingRows = Math.max(SOLO_LIST_MIN_ROWS, Math.floor(el.clientHeight / rowHeight));
    setMaxSoloRows((prev) => (prev === fittingRows ? prev : fittingRows));
  }, [visualMode]);

  useEffect(() => {
    if (visualMode !== "DIGITURNO") return;

    const schedule = () => requestAnimationFrame(() => remeasureSoloRows());

    schedule();
    const el = soloListContainerRef.current;
    if (!el) return;

    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    window.addEventListener("resize", schedule);

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [visualMode, remeasureSoloRows, ultimosDigiturnoCount, history.length, maxSoloRows]);

  const triggerDigiturnoSpotlight = useCallback((dturno: DigiturnoLlamadoEvent, chimeKey: string) => {
    const rellamado = digiturnoSeenTurnoIdsRef.current.has(dturno.turno_id);
    digiturnoSeenTurnoIdsRef.current.add(dturno.turno_id);
    setDigiturnoSpotlight({
      eventKey: chimeKey,
      codigo_ficha: dturno.codigo_ficha,
      ventanilla_numero: dturno.ventanilla_numero,
      rellamado,
      rol_llamado: dturno.rol_llamado ?? null,
    });
    if (spotlightTimerRef.current !== null) {
      window.clearTimeout(spotlightTimerRef.current);
    }
    spotlightTimerRef.current = window.setTimeout(() => {
      spotlightTimerRef.current = null;
      setDigiturnoSpotlight(null);
    }, DIGITURNO_SPOTLIGHT_MS);
  }, []);

  const applyCurrentCall = useCallback((ev: PatientCallEvent) => {
    displayingCallIdRef.current = ev.call_id;
    flushSync(() => {
      setCurrentCall(eventToCall(ev));
      setMode("calling");
    });
  }, []);

  const syncQueueSize = () => setQueueSize(queueRef.current.length);

  const upsertLlamadorHistoryHead = useCallback(
    (ev: PatientCallEvent, canonicalKey: string, registeredAtMs: number) => {
      const fechaMs = Date.parse(ev.fecha_llamada);
      const entry: HistoryEntry = {
        paciente_nombre: ev.paciente_nombre,
        consultorio_numero: ev.consultorio_numero,
        call_id: ev.call_id > 0 ? ev.call_id : null,
        canonicalKey,
        registeredAtMs: Number.isFinite(fechaMs) ? fechaMs : registeredAtMs,
      };
      setHistory((prev) => {
        const filtered = prev.filter(
          (item) =>
            item.canonicalKey !== canonicalKey &&
            (ev.call_id <= 0 || item.call_id !== ev.call_id),
        );
        return [entry, ...filtered].slice(0, WAITING_HISTORY_BUFFER);
      });
    },
    [],
  );

  const markCallKnownSilent = useCallback((ev: PatientCallEvent) => {
    if (ev.call_id > 0) {
      seenCallIdsRef.current.add(ev.call_id);
      seenCallIdsRef.current.add(String(ev.call_id));
    }
    spokenAudioKeysRef.current.add(medicalCallAudioKey(ev));
  }, []);

  const returnToWaiting = useCallback(() => {
    displayingCallIdRef.current = null;
    setMode("waiting");
    setCurrentCall(null);
  }, []);

  const getAudioContext = () => {
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
    const ctx = audioCtxRef.current;
    if (ctx.state === "suspended") setAudioNeedsUnlock(true);
    return ctx;
  };

  const unlockScreenAudio = useCallback(async () => {
    const ctx = getAudioContext();
    await resumeAudioContext(ctx);
    if ("speechSynthesis" in window) {
      window.speechSynthesis.resume();
      initScreenSpeechVoices();
    }
    setAudioNeedsUnlock(false);
  }, []);

  const runQueueProcessor = useCallback(() => {
    if (processorChainRef.current) return processorChainRef.current;

    const runId = ++processorRunIdRef.current;
    processingRef.current = true;

    const chain = (async () => {
      let touchedPatientQueue = false;
      try {
        while (queueRef.current.length > 0) {
          if (runId !== processorRunIdRef.current) break;

          const ev = queueRef.current.shift();
          touchedPatientQueue = true;
          syncQueueSize();
          if (!ev) continue;

          if (displayingCallIdRef.current !== ev.call_id) {
            applyCurrentCall(ev);
          }

          if (ev.play_audio !== false) {
            const audioKey = medicalCallAudioKey(ev);
            if (lastSpokenCallKeyRef.current !== audioKey) {
              lastSpokenCallKeyRef.current = audioKey;
              const speechSessionId = ++speechSessionIdRef.current;
              cancelPatientSpeech();
              lastSpokenCallKeyRef.current = audioKey;
              const ctx = getAudioContext();
              await resumeAudioContext(ctx);
              await playDingDongAsync(ctx);
              if (runId !== processorRunIdRef.current) break;
              await sleep(600);
              await speakPatientCallAsync(ev.paciente_nombre, ev.consultorio_numero, {
                dedupeKey: audioKey,
                sessionId: speechSessionId,
              });
            }
          }

          if (runId !== processorRunIdRef.current) break;

          await sleep(QUEUE_ITEM_DISPLAY_MS);
          if (runId !== processorRunIdRef.current) break;

          if (queueRef.current.length > 0) {
            const next = queueRef.current[0];
            if (next) applyCurrentCall(next);
          }
        }
      } finally {
        processingRef.current = false;
        processorChainRef.current = null;
        syncQueueSize();
        if (runId === processorRunIdRef.current && queueRef.current.length === 0 && touchedPatientQueue) {
          returnToWaiting();
        }
      }
    })();

    processorChainRef.current = chain;
    return chain;
  }, [applyCurrentCall, returnToWaiting]);

  const enqueueCall = useCallback(
    (ev: PatientCallEvent) => {
      queueRef.current.push(ev);
      syncQueueSize();
      if (!processingRef.current) {
        void runQueueProcessor();
      }
    },
    [runQueueProcessor],
  );

  const registerIncomingCall = useCallback(
    (raw: PatientCallEvent, fromHistorySync: boolean) => {
      const paciente = raw.paciente_nombre?.trim();
      if (!paciente) return;

      const canonicalKey = buildCanonicalCallKey(
        cfg.salaId,
        raw.consultorio_numero,
        paciente,
      );
      const now = Date.now();

      upsertLlamadorHistoryHead(raw, canonicalKey, now);

      const historyOnly = fromHistorySync || raw.play_audio === false;
      if (historyOnly) {
        markCallKnownSilent(raw);
        return;
      }

      if (raw.call_id > 0) {
        const idKey = String(raw.call_id);
        if (seenCallIdsRef.current.has(raw.call_id) || seenCallIdsRef.current.has(idKey)) {
          return;
        }
        seenCallIdsRef.current.add(raw.call_id);
        seenCallIdsRef.current.add(idKey);
      }

      enqueueCall({ ...raw, play_audio: true });
    },
    [cfg.salaId, enqueueCall, markCallKnownSilent, upsertLlamadorHistoryHead],
  );

  const hydrateLlamadosMedicosHistorial = useCallback(
    (
      items: Array<LlamadoMedicoHistorial | PatientCallEvent | Record<string, unknown>>,
      options?: { liveCallId?: number },
    ) => {
      const normalized = items
        .map((raw) => coerceLlamadoMedicoHistorial(raw))
        .filter((row): row is LlamadoMedicoHistorial => row !== null);
      if (!normalized.length) return;

      setHistory(historyEntriesFromLlamados(normalized, cfg.salaId));
      for (const raw of normalized) {
        const ev: PatientCallEvent = {
          type: "patient_call",
          call_id: raw.call_id,
          paciente_nombre: raw.paciente_nombre,
          consultorio_numero: raw.consultorio_numero,
          sala_nombre: raw.sala_nombre,
          sede_nombre: raw.sede_nombre,
          fecha_llamada: raw.fecha_llamada,
          fecha_expiracion: raw.fecha_expiracion,
          play_audio: false,
        };
        if (raw.call_id > 0 && options?.liveCallId !== raw.call_id) {
          seenCallIdsRef.current.add(raw.call_id);
          seenCallIdsRef.current.add(String(raw.call_id));
        }
        if (options?.liveCallId !== raw.call_id) {
          spokenAudioKeysRef.current.add(medicalCallAudioKey(ev));
        }
      }
    },
    [cfg.salaId],
  );

  const onIdle = useCallback(() => {
    processorRunIdRef.current += 1;
    cancelPatientSpeech();
    processingRef.current = false;
    processorChainRef.current = null;
    queueRef.current = [];
    syncQueueSize();
    returnToWaiting();
  }, [returnToWaiting]);

  const resetLocalQueue = useCallback(() => {
    processorRunIdRef.current += 1;
    cancelPatientSpeech();
    processingRef.current = false;
    processorChainRef.current = null;
    queueRef.current = [];
    seenCallIdsRef.current.clear();
    spokenAudioKeysRef.current.clear();
    lastSpokenCallKeyRef.current = null;
    displayingCallIdRef.current = null;
    syncQueueSize();
    if (historyDisplayTimerRef.current !== null) {
      window.clearTimeout(historyDisplayTimerRef.current);
      historyDisplayTimerRef.current = null;
    }
    returnToWaiting();
  }, [returnToWaiting]);

  const handleClearQueue = useCallback(async () => {
    if (clearingQueue) return;
    setClearingQueue(true);
    resetLocalQueue();
    try {
      await api.clearPantallaQueue(cfg.salaId, token);
    } catch {
      /* UI ya reiniciada localmente */
    } finally {
      setClearingQueue(false);
    }
  }, [cfg.salaId, token, clearingQueue, resetLocalQueue]);

  const onExpire = useCallback(() => {
    processorRunIdRef.current += 1;
    cancelPatientSpeech();
    processingRef.current = false;
    processorChainRef.current = null;
    queueRef.current = [];
    seenCallIdsRef.current.clear();
    spokenAudioKeysRef.current.clear();
    lastSpokenCallKeyRef.current = null;
    syncQueueSize();
    if (historyDisplayTimerRef.current !== null) {
      window.clearTimeout(historyDisplayTimerRef.current);
      historyDisplayTimerRef.current = null;
    }
    returnToWaiting();
  }, [returnToWaiting]);

  useCallExpiry(currentCall, onExpire);
  useEffect(
    () => () => {
      processorRunIdRef.current += 1;
      if (historyDisplayTimerRef.current !== null) {
        window.clearTimeout(historyDisplayTimerRef.current);
      }
      if (spotlightTimerRef.current !== null) {
        window.clearTimeout(spotlightTimerRef.current);
      }
    },
    [],
  );

  const refreshDigiturnoEstado = useCallback(async () => {
    if (!pantallaIdentificador) return;
    try {
      const estado = await api.digiturno.pantallaEstado(token, pantallaIdentificador);
      setDigiturnoEstado(estado);
      if (estado.llamados_medicos?.length) {
        hydrateLlamadosMedicosHistorial(estado.llamados_medicos);
      }
    } catch {
      /* mantener último estado */
    }
  }, [token, pantallaIdentificador, hydrateLlamadosMedicosHistorial]);

  useEffect(() => {
    void refreshDigiturnoEstado();
  }, [refreshDigiturnoEstado]);

  useEffect(() => {
    const id = window.setInterval(() => void refreshDigiturnoEstado(), 12_000);
    return () => window.clearInterval(id);
  }, [refreshDigiturnoEstado]);

  const loadVideoConfigMe = useCallback(() => {
    void api.pantalla.getVideoConfigMe(token).then(setVideoConfig).catch(() => {});
  }, [token]);

  useEffect(() => {
    loadVideoConfigMe();
  }, [loadVideoConfigMe]);

  const screenPresence = useMemo((): PantallaVideoPresenceMessage | null => {
    if (!usuarioId || !username) return null;
    return {
      type: "pantalla_video_presence",
      usuario_id: usuarioId,
      username,
      sede_id: cfg.sedeId,
      sede_nombre: cfg.sedeNombre,
      sala_id: cfg.salaId,
      sala_nombre: cfg.salaNombre,
      modo_pantalla: visualMode,
    };
  }, [usuarioId, username, cfg, visualMode]);

  const onAuxiliaryMessage = useCallback(
    (msg: ScreenWsMessage) => {
      if (msg.type === "VIDEO_CONFIG_UPDATED") {
        const target = "target_usuario_id" in msg ? msg.target_usuario_id : null;
        if (target != null && target !== usuarioId) {
          return;
        }
        loadVideoConfigMe();
        return;
      }
      if (msg.type === "digiturno_cola_actualizada") {
        void refreshDigiturnoEstado();
        return;
      }
      if (msg.type === "digiturno_llamado" && visualMode !== "LLAMADOR") {
        void refreshDigiturnoEstado();
        const chimeKey = digiturnoLlamadoEventKey(msg);
        if (digiturnoChimePendingKeysRef.current.has(chimeKey)) return;
        digiturnoChimePendingKeysRef.current.add(chimeKey);
        if (lastDigiturnoChimeKeyRef.current !== chimeKey) {
          lastDigiturnoChimeKeyRef.current = chimeKey;
          triggerDigiturnoSpotlight(msg, chimeKey);
          enqueueDigiturnoChimeAsync();
        }
        window.setTimeout(() => {
          digiturnoChimePendingKeysRef.current.delete(chimeKey);
        }, DIGITURNO_SPOTLIGHT_MS);
      }
    },
    [refreshDigiturnoEstado, triggerDigiturnoSpotlight, visualMode, usuarioId, loadVideoConfigMe],
  );

  const { status, browserOnline } = useSalaWebSocket({
    salaId: cfg.salaId,
    token,
    enabled: true,
    sessionStartedAtMs: sessionOpenedAtRef.current,
    onRegisterIncomingCall: registerIncomingCall,
    onHydrateLlamadosMedicos: hydrateLlamadosMedicosHistorial,
    onIdle,
    onAuxiliaryMessage,
    listenPatientCalls: visualMode !== "DIGITURNO",
    screenPresence,
  });

  const isMedicoCalling = visualMode !== "DIGITURNO" && mode === "calling" && Boolean(currentCall);
  const showMedicoOverlay = isMedicoCalling;
  const panelShowsMedicoCalling = isMedicoCalling && !showMedicoOverlay;
  const connectionLost =
    !browserOnline || status === "connecting" || status === "reconnecting";
  const sedeSala = `${cfg.sedeNombre} · ${cfg.salaNombre}`;
  const digiturnoActivo = isDigiturnoLlamadoActivo(digiturnoEstado?.llamado_activo ?? null);
  const llamandoAhora =
    (visualMode !== "DIGITURNO" && isMedicoCalling) ||
    (visualMode !== "LLAMADOR" && digiturnoActivo);

  const cambiarModo = (modo: ModoVisualizacion) => {
    onVisualModeChange(modo);
    if (modo !== "LLAMADOR") void refreshDigiturnoEstado();
  };

  const showDigiturnoSpotlight = digiturnoSpotlight !== null && visualMode !== "LLAMADOR";
  const hayPacienteLlamado = showMedicoOverlay && Boolean(currentCall);
  const overlayDigiturnoTurno =
    showDigiturnoSpotlight && !hayPacienteLlamado ? digiturnoSpotlight : null;
  const sidebarDigiturnoTurno =
    showDigiturnoSpotlight && hayPacienteLlamado && visualMode === "AMBOS" ? digiturnoSpotlight : null;

  const rightColumn =
    visualMode === "AMBOS" ? (
      <div className="flex h-full min-h-0 max-h-[34dvh] flex-col gap-1.5 sm:gap-2 lg:max-h-none lg:gap-3 2xl:gap-3.5">
        <div className={`flex min-h-0 flex-1 flex-col overflow-hidden ${TV_CARD} ${TV_CARD_PAD_DIGITURNO_AMBOS}`}>
          <DigiturnoTvPanel
            embedded
            compact
            animated
            estado={digiturnoEstado}
            title="Digiturno"
            maxUltimos={WAITING_HISTORY_DISPLAY}
            className="min-h-0 flex-1"
          />
        </div>
        <div className={`flex min-h-0 flex-1 flex-col overflow-hidden ${TV_CARD} ${TV_CARD_PAD_DIGITURNO_AMBOS}`}>
          <MedicoLivePanel
            embedded
            compact
            maxVisible={WAITING_HISTORY_DISPLAY}
            className="min-h-0 flex-1"
            history={history}
            currentCall={currentCall}
            isCalling={panelShowsMedicoCalling}
            title="Llamador pacientes"
          />
        </div>
      </div>
    ) : visualMode === "DIGITURNO" ? (
      <div
        className={`flex h-full min-h-0 flex-1 flex-col overflow-hidden ${TV_CARD} ${TV_CARD_PAD_SOLO_DIGITURNO}`}
      >
        <DigiturnoTvPanel
          embedded
          compact
          animated
          dynamicFill
          soloDigiturnoTvLayout
          listContainerRef={soloListContainerRef}
          estado={digiturnoEstado}
          title="Digiturno · Facturación"
          maxUltimos={maxSoloRows}
          className="min-h-0 flex-1"
        />
      </div>
    ) : (
      <div className={`flex h-full min-h-0 flex-1 flex-col overflow-hidden ${TV_CARD} ${TV_CARD_PAD_SOLO}`}>
        <MedicoLivePanel
          embedded
          compact
          dynamicFill
          largeSoloLlamadorLayout
          listContainerRef={soloListContainerRef}
          maxVisible={3}
          title="Llamador pacientes"
          className="min-h-0 flex-1"
          history={history}
          currentCall={currentCall}
          isCalling={panelShowsMedicoCalling}
        />
      </div>
    );

  return (
    <div className="flex min-h-[100dvh] max-h-[100dvh] select-none flex-col justify-start overflow-hidden bg-slate-50/70 px-3 py-2 sm:px-4 sm:py-2.5 md:px-6 lg:min-h-screen lg:max-h-none lg:justify-between lg:overflow-visible lg:px-8 lg:py-4 xl:px-10 2xl:px-14 2xl:py-6">
      <header className={`${CONTENT_WIDTH} flex shrink-0 flex-wrap items-center justify-between gap-2 sm:gap-3`}>
        <BrandLogo className="h-7 w-auto shrink-0 object-contain sm:h-8 md:h-9 lg:h-10 2xl:h-12" />
        <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-end gap-2 text-xs text-slate-500 sm:gap-3">
          {connectionLost && (
            <span
              className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-amber-700"
              role="status"
              aria-live="polite"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
              Reconectando…
            </span>
          )}
          {audioNeedsUnlock && (
            <button
              type="button"
              onClick={() => void unlockScreenAudio()}
              className="h-8 shrink-0 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              Activar audio
            </button>
          )}
          <ModoToolbar
            visualMode={visualMode}
            onModo={cambiarModo}
            onChangeSala={() => navigate("/pantalla/setup")}
            onLogout={logout}
          />
        </div>
      </header>

      <main className="relative flex min-h-0 w-full flex-1 flex-col overflow-hidden lg:overflow-visible">
        <div
          className={`flex flex-1 flex-col transition-opacity duration-200 ease-out ${
            hayPacienteLlamado
              ? "pointer-events-none invisible opacity-0"
              : "visible opacity-100"
          }`}
          aria-hidden={hayPacienteLlamado}
        >
          <div
            className={`${CONTENT_WIDTH} flex min-h-0 flex-1 flex-col gap-2 py-1 sm:gap-2.5 sm:py-2 lg:my-auto lg:flex-none lg:gap-6 lg:py-2 2xl:gap-8`}
          >
            <CentralStatusHeader sedeSala={sedeSala} llamandoAhora={llamandoAhora} />
            {queueSize > 0 && isMedicoCalling && (
              <p className="shrink-0 text-center text-xs text-rose-700 sm:text-sm">
                ({queueSize} en cola)
              </p>
            )}
            <div className="grid min-h-0 w-full flex-1 grid-cols-1 content-start items-stretch gap-2 sm:gap-2.5 lg:flex-none lg:grid-cols-[1.28fr_1fr] lg:gap-4 xl:grid-cols-[1.35fr_1fr] xl:gap-5 2xl:gap-6">
              <div className="flex w-full shrink-0 items-center justify-center lg:my-0 lg:shrink lg:justify-start">
                <div
                  className="aspect-video w-[min(100%,calc(38dvh*16/9))] max-h-[38dvh] overflow-hidden rounded-2xl border border-slate-200/80 shadow-sm lg:h-auto lg:max-h-none lg:w-full lg:max-w-full"
                  style={{ aspectRatio: "16 / 9" }}
                >
                  <PantallaInstitutionalPlayer
                    config={videoConfig}
                    suspended={hayPacienteLlamado}
                    fillParent
                  />
                </div>
              </div>
              <div className="flex min-h-0 w-full shrink-0 flex-col lg:h-full lg:min-h-0 lg:shrink">
                {rightColumn}
              </div>
            </div>
          </div>
        </div>

        <div
          className={`absolute inset-0 z-10 flex min-h-0 flex-col bg-slate-50/95 transition-opacity duration-200 ease-out ${
            hayPacienteLlamado && currentCall
              ? "visible opacity-100"
              : "pointer-events-none invisible opacity-0"
          }`}
          aria-hidden={!hayPacienteLlamado}
        >
          {currentCall ? (
            <MedicoCallingScene
              visualMode={visualMode}
              currentCall={currentCall}
              digiturnoEstado={digiturnoEstado}
              llamadoDigiturnoActivo={sidebarDigiturnoTurno}
            />
          ) : null}
        </div>
      </main>

      <DigiturnoTicketSpotlight turno={overlayDigiturnoTurno} />

      {visualMode !== "DIGITURNO" && (
        <button
          type="button"
          onClick={() => void handleClearQueue()}
          disabled={clearingQueue}
          title="Limpiar cola de llamadas"
          aria-label="Limpiar cola de llamadas"
          className="fixed bottom-2.5 right-2.5 z-50 flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white/90 text-gray-500 opacity-40 shadow-md backdrop-blur transition-opacity hover:border-rose-300 hover:text-rose-600 hover:opacity-100 disabled:opacity-30"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden>
            <path d="M11 1.5v1h2v-1a1 1 0 0 0-1-1h-1a1 1 0 0 0-1 1Zm-5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v1h3.5a1 1 0 1 1 0 2h-.653l-1.064 12.5A2.5 2.5 0 0 1 16.88 22H7.12a2.5 2.5 0 0 1-2.493-2.25L3.153 8.5H2.5a1 1 0 1 1 0-2H6V5.5Zm2 0v1h8v-1H8Zm1.347 3.5-.95 11.4h8.206l-.95-11.4H9.347Z" />
          </svg>
        </button>
      )}
    </div>
  );
}

function ModoToolbar({
  visualMode,
  onModo,
  onChangeSala,
  onLogout,
}: {
  visualMode: ModoVisualizacion;
  onModo: (m: ModoVisualizacion) => void;
  onChangeSala: () => void;
  onLogout: () => void;
}) {
  const toolbarBtn =
    "inline-flex shrink-0 items-center whitespace-nowrap rounded-xl border border-slate-200 bg-white/80 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-900 sm:px-3.5 sm:py-2 sm:text-sm 2xl:text-base";

  return (
    <div className="flex shrink-0 items-center gap-3">
      <CustomSelect
        size="sm"
        className="w-44 shrink-0"
        value={visualMode}
        aria-label="Modo de visualización"
        options={[
          { value: "LLAMADOR", label: "Llamador" },
          { value: "DIGITURNO", label: "Digiturno" },
          { value: "AMBOS", label: "Ambos" },
        ]}
        onChange={(v) => void onModo(v as ModoVisualizacion)}
      />
      <button
        type="button"
        onClick={onChangeSala}
        className={`${toolbarBtn} hover:border-rose-200 hover:text-rose-600`}
      >
        Cambiar sala
      </button>
      <button
        type="button"
        onClick={onLogout}
        className={`${toolbarBtn} hover:border-rose-200 hover:text-rose-600`}
      >
        Cerrar sesión
      </button>
    </div>
  );
}

export default function PantallaViewPage() {
  useDocumentTitle("Pantalla · Digiturno");
  const { token, rol, username, isAuthenticated } = useAuth();
  const [usuarioId, setUsuarioId] = useState<number | null>(null);
  const cfg = loadPantallaConfig();
  const [visualMode, setVisualMode] = useState<ModoVisualizacion>(() => {
    if (!cfg) return "LLAMADOR";
    const fromCfg = cfg.modoVisualizacion;
    if (fromCfg === "LLAMADOR" || fromCfg === "DIGITURNO" || fromCfg === "AMBOS") return fromCfg;
    const local = loadPantallaModoLocal(cfg.salaId);
    if (local === "LLAMADOR" || local === "DIGITURNO" || local === "AMBOS") return local;
    return "LLAMADOR";
  });

  const pantallaIdentificador = cfg ? String(cfg.salaId) : "";

  useEffect(() => {
    if (!token) return;
    void api.me(token)
      .then((u) => setUsuarioId(u.id))
      .catch(() => setUsuarioId(null));
  }, [token]);

  const persistVisualMode = useCallback(
    (modo: ModoVisualizacion) => {
      setVisualMode(modo);
      if (!cfg) return;
      savePantallaModoLocal(cfg.salaId, modo);
      const stored = loadPantallaConfig();
      if (stored) {
        savePantallaConfig({ ...stored, modoVisualizacion: modo });
      }
    },
    [cfg],
  );

  if (!isAuthenticated || !token) return <Navigate to="/login" replace />;
  if (rol !== "PANTALLA" && rol !== "ADMIN") return <Navigate to="/login" replace />;
  if (!cfg) return <Navigate to="/pantalla/setup" replace />;
  if (usuarioId == null || !username) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Cargando sesión de pantalla…
      </div>
    );
  }

  return (
    <PantallaViewInner
      cfg={cfg}
      token={token}
      usuarioId={usuarioId}
      username={username}
      visualMode={visualMode}
      pantallaIdentificador={pantallaIdentificador}
      onVisualModeChange={persistVisualMode}
    />
  );
}
