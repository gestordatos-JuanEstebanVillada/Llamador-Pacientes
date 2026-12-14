import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { History, Stethoscope } from "lucide-react";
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
import { api } from "../../lib/api";
import { useCallExpiry, useSalaWebSocket } from "../../hooks/useScreenWebSocket";
import {
  INCOMING_CALL_DEDUP_MS,
  buildCanonicalCallKey,
  markIncomingCallAccepted,
  shouldIgnoreIncomingCall,
} from "../../lib/incomingCallDedup";
import {
  cancelPatientSpeech,
  enqueueDigiturnoChimeAsync,
  initScreenSpeechVoices,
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
import { DigiturnoTvPanel, isDigiturnoLlamadoActivo } from "../../components/pantalla/DigiturnoTvPanel";
import { digiturnoLlamadoEventKey } from "../../lib/digiturnoLlamadoKey";
import type {
  CurrentCall,
  DigiturnoLlamadoEvent,
  ModoVisualizacion,
  PantallaDigiturnoEstado,
  PatientCallEvent,
  ScreenWsMessage,
} from "../../types";
import institutionalVideoUrl from "../../../video/Videos pantallas unificado - Julio.mp4";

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

const WAITING_HISTORY_MAX = 3;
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

const institutionalVideoBlobCache: {
  objectUrl: string | null;
  inflight: Promise<string> | null;
} = {
  objectUrl: null,
  inflight: null,
};

function releaseInstitutionalVideoBlob(): void {
  if (institutionalVideoBlobCache.objectUrl) {
    URL.revokeObjectURL(institutionalVideoBlobCache.objectUrl);
    institutionalVideoBlobCache.objectUrl = null;
  }
}

async function resolveInstitutionalPlaybackSrc(fallbackSrc: string): Promise<string> {
  if (institutionalVideoBlobCache.objectUrl) {
    return institutionalVideoBlobCache.objectUrl;
  }
  if (!institutionalVideoBlobCache.inflight) {
    institutionalVideoBlobCache.inflight = (async () => {
      try {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          return fallbackSrc;
        }
        const response = await fetch(fallbackSrc);
        if (!response.ok) throw new Error("video fetch failed");
        const blob = await response.blob();
        releaseInstitutionalVideoBlob();
        const objectUrl = URL.createObjectURL(blob);
        institutionalVideoBlobCache.objectUrl = objectUrl;
        return objectUrl;
      } catch {
        return fallbackSrc;
      } finally {
        institutionalVideoBlobCache.inflight = null;
      }
    })();
  }
  return institutionalVideoBlobCache.inflight;
}

const DEFAULT_VIDEO_ASPECT = "16 / 9";

function WaitingInstitutionalVideo({ suspended = false }: { suspended?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const needsReloadRef = useRef(false);
  const reloadTimerRef = useRef<number | undefined>(undefined);
  const objectUrlRef = useRef<string | null>(null);
  const [playbackSrc, setPlaybackSrc] = useState(institutionalVideoUrl);
  const [aspectRatio, setAspectRatio] = useState(DEFAULT_VIDEO_ASPECT);

  const syncVideoAspect = useCallback(() => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video?.videoHeight) return;
    setAspectRatio(`${video.videoWidth} / ${video.videoHeight}`);
  }, []);

  const recoverVideoPlayback = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;

    const src = await resolveInstitutionalPlaybackSrc(institutionalVideoUrl);
    objectUrlRef.current =
      src !== institutionalVideoUrl ? src : objectUrlRef.current ?? null;
    setPlaybackSrc(src);

    const shouldRecover =
      needsReloadRef.current ||
      video.error != null ||
      video.paused ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA;

    if (!shouldRecover && !video.paused && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      needsReloadRef.current = false;
      return;
    }

    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    const currentSrc = video.currentSrc || video.getAttribute("src") || "";
    if (currentSrc !== src) {
      video.src = src;
    }

    try {
      video.load();
      await video.play();
      needsReloadRef.current = false;
    } catch {
      /* autoplay bloqueado hasta interacción en setup */
    }
  }, []);

  const scheduleReloadIfOnline = useCallback(() => {
    needsReloadRef.current = true;
    if (!navigator.onLine) return;
    if (reloadTimerRef.current !== undefined) {
      window.clearTimeout(reloadTimerRef.current);
    }
    reloadTimerRef.current = window.setTimeout(() => {
      reloadTimerRef.current = undefined;
      void recoverVideoPlayback();
    }, 1000);
  }, [recoverVideoPlayback]);

  useEffect(() => {
    let mounted = true;

    void resolveInstitutionalPlaybackSrc(institutionalVideoUrl).then((src) => {
      if (!mounted) return;
      objectUrlRef.current = src !== institutionalVideoUrl ? src : null;
      setPlaybackSrc(src);
      void recoverVideoPlayback();
    });

    const onOnline = () => {
      void resolveInstitutionalPlaybackSrc(institutionalVideoUrl).then(() => {
        void recoverVideoPlayback();
      });
    };

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const video = videoRef.current;
      if (video?.paused) {
        void recoverVideoPlayback();
      }
    };

    const onPageHide = () => {
      releaseInstitutionalVideoBlob();
      objectUrlRef.current = null;
    };

    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      mounted = false;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      if (reloadTimerRef.current !== undefined) {
        window.clearTimeout(reloadTimerRef.current);
      }
    };
  }, [recoverVideoPlayback]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {});
    }
  }, [playbackSrc]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (suspended) {
      video.pause();
      return;
    }
    void video.play().catch(() => {});
  }, [suspended]);

  return (
    <div
      className="relative mx-auto w-full max-w-full overflow-hidden rounded-xl bg-slate-100"
      style={{ aspectRatio }}
    >
      <div
        className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center"
        aria-hidden
      >
        <BrandLogo className="h-16 w-auto opacity-40 sm:h-20 lg:h-24" />
      </div>
      <video
        ref={videoRef}
        src={playbackSrc}
        autoPlay
        loop
        muted
        playsInline
        onError={scheduleReloadIfOnline}
        onStalled={scheduleReloadIfOnline}
        onEmptied={scheduleReloadIfOnline}
        onLoadedMetadata={syncVideoAspect}
        className="relative z-10 h-full w-full object-contain"
        aria-label="Video institucional Fundación La Liga"
      />
    </div>
  );
}

const TV_CARD =
  "rounded-2xl border border-slate-200/60 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)]";

function PacienteLlamadoTypography({ currentCall }: { currentCall: CurrentCall }) {
  const nombre = currentCall.paciente_nombre.toUpperCase();

  return (
    <>
      <span className="text-xs font-bold uppercase tracking-[0.22em] text-[#E11D48] sm:text-sm">
        PACIENTE LLAMADO
      </span>
      <h1 className="my-3 break-words text-[clamp(2.2rem,4.2vw,4.5rem)] font-black uppercase leading-[1.08] tracking-tight text-slate-900">
        {nombre}
      </h1>
      <p className="mt-1 text-[clamp(1.5rem,2.4vw,2.6rem)] font-medium text-slate-600">
        Consultorio{" "}
        <span className="font-extrabold text-[#E11D48]">{currentCall.consultorio_numero}</span>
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
      <div className="relative flex w-full flex-1 flex-col items-center justify-center px-6 min-h-[calc(100vh-80px)]">
        <motion.div
          key={currentCall.call_id}
          className="mx-auto flex w-full max-w-3xl flex-col items-center justify-center px-4 text-center xl:max-w-4xl lg:pr-[315px] xl:pr-[240px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={PATIENT_FADE}
        >
          <PacienteLlamadoTypography currentCall={currentCall} />
        </motion.div>

        <aside className="z-20 mt-6 flex w-full max-w-sm flex-col gap-3 lg:absolute lg:right-6 lg:top-4 lg:mt-0 lg:w-[290px]">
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
    <div className="shrink-0 px-4 pt-4 pb-6 text-center">
      <p
        className={`text-sm font-bold uppercase tracking-[0.2em] text-[#E11D48] sm:text-base ${
          llamandoAhora ? "animate-pulse" : ""
        }`}
      >
        {llamandoAhora ? "LLAMANDO AHORA" : "EN ESPERA"}
      </p>
      <p className="mt-1 text-base font-medium text-slate-600 sm:text-lg">{sedeSala}</p>
      <WaitingClock className="mt-1 text-6xl font-light tracking-tight text-slate-800 tabular-nums sm:text-7xl" />
    </div>
  );
}

function MedicoLivePanel({
  history,
  currentCall,
  isCalling,
  className = "",
  embedded = false,
  title = "Llamador pacientes",
  soloLlamador = false,
}: {
  history: HistoryEntry[];
  currentCall: CurrentCall | null;
  isCalling: boolean;
  className?: string;
  embedded?: boolean;
  title?: string;
  /** Estilo del modo único LLAMADOR (solo «Últimos Llamados» en cabecera). */
  soloLlamador?: boolean;
}) {
  const visible = history.slice(0, WAITING_HISTORY_MAX);

  const body = (
  <>
      {soloLlamador ? (
        <div className="flex shrink-0 items-center gap-2">
          <History className="h-5 w-5 shrink-0 text-[#E11D48] sm:h-6 sm:w-6" aria-hidden />
          <h2 className="text-[clamp(0.95rem,1.5vw,1.25rem)] font-semibold text-slate-800">Últimos Llamados</h2>
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-2">
          <Stethoscope className="h-4 w-4 text-[#E11D48]" aria-hidden />
          <h2 className="text-base font-bold text-slate-800">{title}</h2>
        </div>
      )}

      <div className="mt-3 flex min-h-0 flex-1 flex-col justify-between overflow-hidden">
        {isCalling && currentCall ? (
          <div className="mb-2 shrink-0 rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-2.5 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#E11D48]">Paciente llamado</p>
            <p className="mt-1 line-clamp-2 text-xl font-black capitalize text-slate-900">{currentCall.paciente_nombre}</p>
            <p className="mt-1 text-sm text-slate-600">
              Consultorio{" "}
              <span className="text-2xl font-black text-[#E11D48]">{currentCall.consultorio_numero}</span>
            </p>
          </div>
        ) : null}

        {visible.length === 0 ? (
          <p
            className={`flex flex-1 items-center justify-center text-xs text-slate-400 ${
              soloLlamador && !isCalling ? "text-center" : ""
            }`}
          >
            Sin llamados recientes en esta sesión.
          </p>
        ) : (
          <>
            {!soloLlamador && (
              <div className="mb-1.5 flex items-center gap-2 text-slate-600">
                <History className="h-3.5 w-3.5 text-[#E11D48]" aria-hidden />
                <span className="text-[11px] font-semibold uppercase tracking-wide">Últimos llamados</span>
              </div>
            )}
            {soloLlamador && visible.length > 0 && (
              <div className="mb-2 flex shrink-0 items-center justify-between border-b border-gray-100 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 sm:text-xs">
                <span>Paciente</span>
                <span>Consultorio</span>
              </div>
            )}
            <ul
              className={`divide-y divide-slate-100 overflow-hidden ${soloLlamador ? "flex min-h-0 flex-1 flex-col justify-evenly" : ""}`}
            >
              {visible.map((item, idx) => (
                <li
                  key={item.canonicalKey || `${item.paciente_nombre}-${item.consultorio_numero}-${idx}`}
                  className="flex items-center justify-between gap-3 py-1.5 sm:py-2"
                >
                  <span
                    className={`min-w-0 flex-1 truncate font-bold capitalize text-slate-800 ${
                      soloLlamador
                        ? "text-[clamp(1rem,2.1vw,1.85rem)]"
                        : "text-base"
                    }`}
                  >
                    {item.paciente_nombre}
                  </span>
                  <span
                    className={`shrink-0 font-black tabular-nums text-[#E11D48] ${
                      soloLlamador ? "text-[clamp(1.35rem,2.9vw,2.6rem)]" : "text-xl"
                    }`}
                  >
                    {item.consultorio_numero}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );

  if (embedded) {
    return <div className={`flex min-h-0 flex-col ${className}`}>{body}</div>;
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
  visualMode,
  pantallaIdentificador,
  onVisualModeChange,
}: {
  cfg: PantallaStoredConfig;
  token: string;
  visualMode: ModoVisualizacion;
  pantallaIdentificador: string;
  onVisualModeChange: (mode: ModoVisualizacion) => void;
}) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [digiturnoEstado, setDigiturnoEstado] = useState<PantallaDigiturnoEstado | null>(null);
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
  const seenIdsRef = useRef<Set<string | number>>(new Set());
  const recentCallsMapRef = useRef<Map<string, number>>(new Map());
  const lastSpokenCallKeyRef = useRef<string | null>(null);
  const speechSessionIdRef = useRef(0);
  const [audioNeedsUnlock, setAudioNeedsUnlock] = useState(false);
  const displayingCallIdRef = useRef<number | null>(null);
  const historyDisplayTimerRef = useRef<number | null>(null);
  const lastDigiturnoChimeKeyRef = useRef<string | null>(null);
  const digiturnoSeenTurnoIdsRef = useRef<Set<number>>(new Set());
  const spotlightTimerRef = useRef<number | null>(null);
  const [digiturnoSpotlight, setDigiturnoSpotlight] = useState<DigiturnoSpotlightTurno | null>(null);

  useEffect(() => {
    initScreenSpeechVoices();
  }, []);

  const triggerDigiturnoSpotlight = useCallback((dturno: DigiturnoLlamadoEvent, chimeKey: string) => {
    const rellamado = digiturnoSeenTurnoIdsRef.current.has(dturno.turno_id);
    digiturnoSeenTurnoIdsRef.current.add(dturno.turno_id);
    setDigiturnoSpotlight({
      eventKey: chimeKey,
      codigo_ficha: dturno.codigo_ficha,
      ventanilla_numero: dturno.ventanilla_numero,
      rellamado,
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

  const appendHistoryOnce = useCallback(
    (ev: PatientCallEvent, canonicalKey: string, registeredAtMs: number) => {
      setHistory((prev) => {
        const windowStart = registeredAtMs - INCOMING_CALL_DEDUP_MS;
        const dup = prev.some(
          (item) =>
            item.canonicalKey === canonicalKey ||
            (ev.call_id > 0 && item.call_id === ev.call_id) ||
            (item.registeredAtMs >= windowStart &&
              item.canonicalKey === canonicalKey),
        );
        const head = prev[0];
        if (
          head &&
          (head.canonicalKey === canonicalKey ||
            (ev.call_id > 0 && head.call_id === ev.call_id))
        ) {
          return prev;
        }
        if (dup) return prev;
        return [
          {
            paciente_nombre: ev.paciente_nombre,
            consultorio_numero: ev.consultorio_numero,
            call_id: ev.call_id > 0 ? ev.call_id : null,
            canonicalKey,
            registeredAtMs,
          },
          ...prev,
        ].slice(0, WAITING_HISTORY_MAX);
      });
    },
    [],
  );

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
      const canonicalKey = buildCanonicalCallKey(
        cfg.salaId,
        raw.consultorio_numero,
        raw.paciente_nombre,
      );
      const now = Date.now();
      if (
        shouldIgnoreIncomingCall(seenIdsRef.current, recentCallsMapRef.current, {
          callId: raw.call_id,
          canonicalKey,
          now,
        })
      ) {
        return;
      }

      markIncomingCallAccepted(seenIdsRef.current, recentCallsMapRef.current, {
        callId: raw.call_id,
        canonicalKey,
        now,
      });

      appendHistoryOnce(raw, canonicalKey, now);

      const historyOnly = fromHistorySync || raw.play_audio === false;
      if (!historyOnly) {
        enqueueCall({ ...raw, play_audio: true });
      }
    },
    [appendHistoryOnce, cfg.salaId, enqueueCall],
  );

  const onIdle = useCallback(() => {
    processorRunIdRef.current += 1;
    cancelPatientSpeech();
    processingRef.current = false;
    processorChainRef.current = null;
    queueRef.current = [];
    seenIdsRef.current.clear();
    recentCallsMapRef.current.clear();
    lastSpokenCallKeyRef.current = null;
    syncQueueSize();
    returnToWaiting();
  }, [returnToWaiting]);

  const resetLocalQueue = useCallback(() => {
    processorRunIdRef.current += 1;
    cancelPatientSpeech();
    processingRef.current = false;
    processorChainRef.current = null;
    queueRef.current = [];
    seenIdsRef.current.clear();
    recentCallsMapRef.current.clear();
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
    seenIdsRef.current.clear();
    recentCallsMapRef.current.clear();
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
    } catch {
      /* mantener último estado */
    }
  }, [token, pantallaIdentificador]);

  useEffect(() => {
    if (visualMode === "LLAMADOR") return;
    void refreshDigiturnoEstado();
    const id = window.setInterval(() => void refreshDigiturnoEstado(), 15_000);
    return () => window.clearInterval(id);
  }, [visualMode, refreshDigiturnoEstado]);

  const onAuxiliaryMessage = useCallback(
    (msg: ScreenWsMessage) => {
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
    [refreshDigiturnoEstado, triggerDigiturnoSpotlight, visualMode],
  );

  const { status, browserOnline } = useSalaWebSocket({
    salaId: cfg.salaId,
    token,
    enabled: true,
    sessionStartedAtMs: sessionOpenedAtRef.current,
    onRegisterIncomingCall: registerIncomingCall,
    onIdle,
    onAuxiliaryMessage,
    listenPatientCalls: visualMode !== "DIGITURNO",
  });

  const isMedicoCalling = visualMode !== "DIGITURNO" && mode === "calling" && Boolean(currentCall);
  const showMedicoOverlay = isMedicoCalling;
  const panelShowsMedicoCalling = isMedicoCalling && !showMedicoOverlay;
  const connectionLost =
    !browserOnline || status === "connecting" || status === "reconnecting";
  const isAmbos = visualMode === "AMBOS";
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

  const videoCardClass = isAmbos
    ? `${TV_CARD} flex w-full items-center justify-center overflow-hidden p-3 lg:col-span-7`
    : `${TV_CARD} flex h-full min-h-0 w-full items-center justify-center overflow-hidden p-2.5`;

  const digiturnoStack = (title: string) => (
    <div className={`flex min-h-0 flex-col px-6 py-4 ${TV_CARD}`}>
      <DigiturnoTvPanel embedded animated estado={digiturnoEstado} title={title} maxUltimos={4} />
    </div>
  );

  const rightColumn =
    visualMode === "AMBOS" ? (
      <div className="grid h-full min-h-0 grid-rows-2 gap-5 self-stretch lg:col-span-5">
        {digiturnoStack("Digiturno")}
        <div className={`flex min-h-0 flex-col px-6 py-4 ${TV_CARD}`}>
          <MedicoLivePanel
            embedded
            history={history}
            currentCall={currentCall}
            isCalling={panelShowsMedicoCalling}
            title="Llamador pacientes"
          />
        </div>
      </div>
    ) : visualMode === "DIGITURNO" ? (
      <div className="flex h-full min-h-0 flex-col justify-between overflow-hidden">
        {digiturnoStack("Digiturno · Facturación")}
      </div>
    ) : (
      <div className={`flex h-full min-h-0 flex-col justify-between overflow-hidden p-6 ${TV_CARD}`}>
        <MedicoLivePanel
          embedded
          soloLlamador
          className="h-full flex-1"
          history={history}
          currentCall={currentCall}
          isCalling={panelShowsMedicoCalling}
        />
      </div>
    );

  return (
    <div className="flex h-screen w-screen select-none flex-col overflow-hidden bg-[#F8FAFC]">
      <header className="flex w-full shrink-0 items-center justify-between gap-4 px-6 pb-2 pt-4">
        <BrandLogo className="h-10 w-auto shrink-0 object-contain" />
        <div className="flex min-w-0 shrink-0 flex-nowrap items-center gap-3 text-xs text-slate-500">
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

      <main className="relative flex min-h-0 flex-1 flex-col">
        <div
          className={`flex min-h-0 flex-1 flex-col transition-opacity duration-200 ease-out ${
            hayPacienteLlamado
              ? "pointer-events-none invisible opacity-0"
              : "visible opacity-100"
          }`}
          aria-hidden={hayPacienteLlamado}
        >
          <CentralStatusHeader sedeSala={sedeSala} llamandoAhora={llamandoAhora} />
          {queueSize > 0 && isMedicoCalling && (
            <div className="shrink-0 text-center text-xs text-rose-700">({queueSize} en cola)</div>
          )}
          <div className="flex min-h-0 flex-1 items-center justify-center px-8 pb-8">
            <div
              className={`mx-auto grid w-full gap-7 ${
                isAmbos
                  ? "max-w-[1440px] items-stretch lg:grid-cols-12"
                  : "max-h-[430px] max-w-6xl items-center lg:grid-cols-2"
              }`}
            >
              <div className={videoCardClass}>
                <WaitingInstitutionalVideo suspended={hayPacienteLlamado} />
              </div>
              {rightColumn}
            </div>
          </div>
        </div>

        <div
          className={`absolute inset-0 z-10 flex min-h-0 flex-col bg-[#f8fafc] transition-opacity duration-200 ease-out ${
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
    "inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-xl border border-slate-200 bg-white/80 px-3 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-900 sm:text-sm";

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
  const { token, rol, isAuthenticated } = useAuth();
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

  return (
    <PantallaViewInner
      cfg={cfg}
      token={token}
      visualMode={visualMode}
      pantallaIdentificador={pantallaIdentificador}
      onVisualModeChange={persistVisualMode}
    />
  );
}
