import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import toast from "react-hot-toast";

import { BrandLogo } from "../../components/BrandLogo";
import { Modal } from "../../components/admin/Modal";
import {
  clearFacturacionConfig,
  loadFacturacionConfig,
  loadFacturacionDraft,
  saveFacturacionConfig,
  saveFacturacionDraft,
  type FacturacionStoredConfig,
} from "../../constants/storage";
import { useAuth } from "../../context/AuthContext";
import { useDigiturnoColaWs, type DigiturnoColaWsEvent } from "../../hooks/useDigiturnoColaWs";
import { ApiHttpError, api } from "../../lib/api";
import { parseDigiturnoTimestamp } from "../../lib/dateBogota";
import { playDingDongAsync } from "../../lib/screenAudio";
import type {
  DigiturnoDestinosReasignacion,
  DigiturnoLetraMini,
  DigiturnoTurno,
  DigiturnoVentanilla,
  Sala,
  Sede,
} from "../../types";

const inputClass =
  "w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100";

const TURNO_ACTIVO_SESSION_PREFIX = "llamador_facturacion_turno_";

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

function elapsedSecondsFromInicio(inicioMs: number): number {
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
) {
  const key = `${TURNO_ACTIVO_SESSION_PREFIX}${userKey}`;
  if (!turno) {
    sessionStorage.removeItem(key);
    return;
  }
  sessionStorage.setItem(key, JSON.stringify({ turno, atencionInicioMs }));
}

function loadTurnoActivoSession(userKey: string): {
  turno: DigiturnoTurno;
  atencionInicioMs: number | null;
} | null {
  try {
    const raw = sessionStorage.getItem(`${TURNO_ACTIVO_SESSION_PREFIX}${userKey}`);
    if (!raw) return null;
    return JSON.parse(raw) as { turno: DigiturnoTurno; atencionInicioMs: number | null };
  } catch {
    return null;
  }
}

export default function FacturacionPage() {
  const { token, username, rol, logout, isAuthenticated } = useAuth();
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [salas, setSalas] = useState<Sala[]>([]);
  const [ventanillas, setVentanillas] = useState<DigiturnoVentanilla[]>([]);

  const [isConfigured, setIsConfigured] = useState(false);
  const [cfg, setCfg] = useState<FacturacionStoredConfig | null>(null);

  const [draftSedeId, setDraftSedeId] = useState<number | "">("");
  const [draftSalaId, setDraftSalaId] = useState<number | "">("");
  const [draftVentanillaId, setDraftVentanillaId] = useState<number | "">("");
  const [continuing, setContinuing] = useState(false);
  const [validatingSession, setValidatingSession] = useState(true);

  const [cola, setCola] = useState<DigiturnoTurno[]>([]);
  const [letrasAsignadas, setLetrasAsignadas] = useState<DigiturnoLetraMini[]>([]);
  const [sinLetrasAsignadas, setSinLetrasAsignadas] = useState(false);
  const colaLenRef = useRef(0);
  const [highlightedTurnoIds, setHighlightedTurnoIds] = useState<Set<number>>(new Set());
  const [turnoActual, setTurnoActual] = useState<DigiturnoTurno | null>(null);
  const [atencionInicioMs, setAtencionInicioMs] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [modalReasignar, setModalReasignar] = useState(false);
  const [destinosReasignacion, setDestinosReasignacion] =
    useState<DigiturnoDestinosReasignacion | null>(null);
  const [salaDestinoId, setSalaDestinoId] = useState<number | "">("");
  const [ventanillaDestinoKey, setVentanillaDestinoKey] = useState<string>("");
  const [cargandoDestinos, setCargandoDestinos] = useState(false);
  const [turnoAtrapadoAlerta, setTurnoAtrapadoAlerta] = useState<string | null>(null);

  const tieneTurnoActivo = turnoActual !== null;

  const resolverInicioAtencionMs = (turno: DigiturnoTurno): number | null => {
    if (turno.estado !== "EN_ATENCION_FACTURACION") return null;
    if (turno.fecha_inicio_fact) {
      return parseDigiturnoTimestamp(turno.fecha_inicio_fact).getTime();
    }
    return Date.now();
  };

  const aplicarTurnoActivo = useCallback(
    (turno: DigiturnoTurno) => {
      const inicio = resolverInicioAtencionMs(turno);
      setTurnoActual(turno);
      setAtencionInicioMs(inicio);
      if (username) persistTurnoActivoSession(username, turno, inicio);
      setTurnoAtrapadoAlerta(null);
    },
    [username],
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
      if (username) {
        const stored = loadTurnoActivoSession(username);
        if (
          stored?.turno &&
          (stored.turno.estado === "EN_ATENCION_FACTURACION" ||
            stored.turno.estado === "LLAMADO_FACTURACION")
        ) {
          aplicarTurnoActivo(stored.turno);
        }
      }
    } catch {
      /* hidratación opcional */
    }
  }, [token, cfg?.ventanillaId, username, aplicarTurnoActivo]);

  useEffect(() => {
    if (!token) return;
    void api.getSedes(token).then((rows) => {
      const list = rows as Sede[];
      setSedes(list);
      if (list.length === 1) setDraftSedeId(list[0].id);
    });
  }, [token]);

  useEffect(() => {
    if (!token || draftSedeId === "") return;
    void api.getSalas(token, Number(draftSedeId)).then((rows) => setSalas(rows as Sala[]));
  }, [token, draftSedeId]);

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
    if (draft?.sedeId) setDraftSedeId(draft.sedeId);
    if (draft?.salaId) setDraftSalaId(draft.salaId);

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
        const ok =
          vent &&
          (!vent.usuario_actual_username || vent.usuario_actual_username === username);
        if (ok) {
          setCfg(stored);
          setIsConfigured(true);
          setDraftSedeId(stored.sedeId);
          setDraftSalaId(stored.salaId);
        } else {
          clearFacturacionConfig();
          saveFacturacionDraft({
            sedeId: stored.sedeId,
            salaId: stored.salaId,
            sedeNombre: stored.sedeNombre,
            salaNombre: stored.salaNombre,
          });
        }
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

  const playColaChime = useCallback(() => {
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      void playDingDongAsync(ctx).finally(() => void ctx.close());
    } catch {
      /* sin audio */
    }
  }, []);

  const reloadCola = useCallback(
    async (event?: DigiturnoColaWsEvent) => {
      if (!token || !cfg) return;
      const prevLen = colaLenRef.current;
      const res = await api.digiturno.getCola(token, cfg.salaId, cfg.ventanillaId);
      setCola(res.turnos);
      setLetrasAsignadas(res.letras_asignadas);
      setSinLetrasAsignadas(res.sin_letras_asignadas);
      if (prevLen === 0 && res.turnos.length >= 1 && event) {
        playColaChime();
        const match = event.codigo_ficha
          ? res.turnos.find((r) => r.codigo_ficha === event.codigo_ficha)
          : res.turnos[res.turnos.length - 1];
        if (match) {
          setHighlightedTurnoIds(new Set([match.id]));
          window.setTimeout(() => setHighlightedTurnoIds(new Set()), 2_000);
        }
      }
    },
    [token, cfg, playColaChime],
  );

  useEffect(() => {
    if (!isConfigured) return;
    void reloadCola();
  }, [isConfigured, reloadCola]);

  const { status: colaWsStatus } = useDigiturnoColaWs(
    isConfigured ? (cfg?.salaId ?? null) : null,
    token,
    (event) => {
      void reloadCola(event);
    },
    isConfigured,
  );

  useEffect(() => {
    if (!isConfigured || !cfg?.ventanillaId) return;
    void hidratarTurnoActivo();
  }, [isConfigured, cfg?.ventanillaId, hidratarTurnoActivo]);

  useEffect(() => {
    if (turnoActual?.estado !== "EN_ATENCION_FACTURACION" || atencionInicioMs == null) {
      setElapsedSeconds(0);
      return;
    }
    const tick = () => setElapsedSeconds(elapsedSecondsFromInicio(atencionInicioMs));
    tick();
    const id = window.setInterval(tick, 1_000);
    return () => window.clearInterval(id);
  }, [turnoActual?.estado, turnoActual?.id, atencionInicioMs]);

  const clearTurnoActivo = useCallback(() => {
    setTurnoActual(null);
    setAtencionInicioMs(null);
    setElapsedSeconds(0);
    if (username) persistTurnoActivoSession(username, null, null);
  }, [username]);

  const handleLiberarAtrapado = useCallback(async () => {
    if (!cfg?.ventanillaId) return;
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
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        Validando puesto de facturación…
      </div>
    );
  }

  const liberarVentanillaActual = async () => {
    if (!cfg?.ventanillaId) return;
    try {
      await api.digiturno.liberarVentanilla(token, cfg.ventanillaId);
    } catch {
      /* intentar continuar aunque falle liberación */
    }
  };

  const handleLogout = async () => {
    try {
      await liberarVentanillaActual();
    } finally {
      clearTurnoActivo();
      clearFacturacionConfig();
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

  const onSedeChange = (sedeId: number) => {
    setDraftSedeId(sedeId);
    setDraftSalaId("");
    setDraftVentanillaId("");
    setSalas([]);
    setVentanillas([]);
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
    try {
      const turno = await api.digiturno.llamarSiguiente(token, cfg.ventanillaId);
      aplicarTurnoActivo(turno);
      await reloadCola();
    } catch (e) {
      if (!manejarConflictoTurno(e)) {
        toast.error(e instanceof Error ? e.message : "Sin fichas en espera");
      }
    }
  };

  const handleReLlamarTv = async () => {
    if (!turnoActual || !cfg?.ventanillaId) return;
    try {
      const turno = await api.digiturno.llamarTurno(token, turnoActual.id, cfg.ventanillaId);
      setTurnoActual(turno);
      if (username) persistTurnoActivoSession(username, turno, atencionInicioMs);
      await reloadCola();
      toastFacturacion(
        "Re-llamado en TV",
        `Ficha ${turno.codigo_ficha} anunciada nuevamente en pantalla TV.`,
        "info",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    }
  };

  const handleIniciarAtencion = async () => {
    if (!turnoActual) return;
    try {
      const turno = await api.digiturno.iniciarAtencion(token, turnoActual.id);
      const inicioMs = Date.now();
      setAtencionInicioMs(inicioMs);
      setTurnoActual(turno);
      if (username) persistTurnoActivoSession(username, turno, inicioMs);
      await reloadCola();
      toastFacturacion(
        "Atención iniciada",
        `Ficha ${turno.codigo_ficha} en atención · El tiempo está corriendo.`,
        "success",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    }
  };

  const handleFinalizarFacturacion = async () => {
    if (!turnoActual) return;
    const codigo = turnoActual.codigo_ficha;
    const duracion = formatElapsedSeconds(elapsedSeconds);
    try {
      await api.digiturno.finalizarFacturacion(token, turnoActual.id);
      clearTurnoActivo();
      await reloadCola();
      toastFacturacion(
        "Facturación finalizada",
        `Ficha ${codigo} enviada a consulta médica · Duración: ${duracion}`,
        "success",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    }
  };

  const handleNoPresentado = async () => {
    if (!turnoActual) return;
    const codigo = turnoActual.codigo_ficha;
  try {
      await api.digiturno.noPresentado(token, turnoActual.id);
      clearTurnoActivo();
      await reloadCola();
      toastFacturacion(
        "No presentado",
        `Ficha ${codigo} marcada como No presentado.`,
        "neutral",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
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
      await reloadCola();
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

  if (!isConfigured) {
    const canContinue =
      draftSedeId !== "" && draftSalaId !== "" && draftVentanillaId !== "" && !continuing;

    return (
      <div className="flex min-h-screen flex-col bg-slate-50">
        <header className="border-b border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
            <BrandLogo className="h-9 w-auto" />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {username && <span className="text-slate-600">{username} · {rol}</span>}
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

        <div className="flex flex-1 flex-col items-center justify-center px-4 py-8">
          <div className="my-auto w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
            <h1 className="text-xl font-semibold text-slate-900">Configuración de Puesto · Facturación</h1>
            <p className="mt-2 text-sm text-slate-500">
              Selecciona la sede, el piso y la ventanilla desde donde vas a atender.
            </p>

            <label className="mt-6 block text-sm font-medium text-slate-700">
              1. Sede
              <select
                className={`${inputClass} mt-1`}
                value={draftSedeId}
                onChange={(e) => onSedeChange(Number(e.target.value))}
              >
                {sedes.length !== 1 && <option value="">Selecciona una sede…</option>}
                {sedes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </label>

            <label className="mt-4 block text-sm font-medium text-slate-700">
              2. Piso / Sala
              <select
                className={`${inputClass} mt-1`}
                value={draftSalaId}
                disabled={draftSedeId === ""}
                onChange={(e) => onSalaChange(Number(e.target.value))}
              >
                <option value="">Selecciona piso o sala…</option>
                {salas.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </label>

            {draftSalaId !== "" && (
              <div className="mt-4">
                <p className="text-sm font-medium text-slate-700">3. Ventanilla</p>
                {ventanillas.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    No hay ventanillas activas configuradas en este piso.
                  </p>
                ) : (
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {ventanillas.map((v) => {
                      const libre = ventanillaDisponible(v);
                      const selected = draftVentanillaId === v.id;
                      const esMia = v.usuario_actual_username === username;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          disabled={!libre}
                          onClick={() => setDraftVentanillaId(v.id)}
                          className={`rounded-xl border px-3 py-3 text-left text-sm transition-colors ${
                            selected
                              ? "border-rose-600 bg-rose-50/50 ring-1 ring-rose-600"
                              : libre
                                ? "border-gray-200 hover:border-rose-200"
                                : "cursor-not-allowed border-gray-100 bg-slate-100 opacity-70"
                          }`}
                        >
                          <span className="text-lg font-bold text-slate-800">{v.numero}</span>
                          <span
                            className={`mt-1 block text-[11px] font-medium ${
                              libre ? (esMia ? "text-emerald-700" : "text-emerald-600") : "text-amber-700"
                            }`}
                          >
                            {libre
                              ? esMia
                                ? "Tu ventanilla"
                                : "Libre"
                              : `Ocupada (${v.usuario_actual_username})`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={!canContinue}
              onClick={() => void continuarFacturacion()}
              className="mt-8 w-full rounded-xl bg-rose-600 py-3 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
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
      <header className="border-b border-gray-200 bg-white px-4 py-3 shadow-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-9 w-auto" />
            <div>
              <p className="text-sm font-semibold text-slate-800">Facturación · Digiturno</p>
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
                  {letrasAsignadas.length > 0 && (
                    <p className="w-full text-[11px] text-slate-600">
                      <span className="font-medium text-slate-500">Atiende:</span>{" "}
                      {letrasAsignadas.map((l) => `${l.letra} · ${l.nombre_eps}`).join(" · ")}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <button
              type="button"
              onClick={() => void handleLiberarAtrapado()}
              className="rounded-xl border border-amber-200 px-3 py-2 text-xs text-amber-800 hover:bg-amber-50"
              title="Libera turnos sin cerrar y los envía a espera de médico"
            >
              ¿Ventanilla bloqueada? Liberar turno atrapado
            </button>
            <button
              type="button"
              onClick={() => void handleCambiarVentanilla()}
              className="rounded-xl border border-gray-200 px-3 py-2 hover:border-rose-200 hover:text-rose-600"
            >
              Cambiar ventanilla
            </button>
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
        <section className="relative rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          {!turnoActual ? (
            <div className="text-center">
              {sinLetrasAsignadas && (
                <div className="mx-auto mb-4 max-w-lg rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  Esta ventanilla no tiene letras asignadas. Configúralas en Administración → Digiturno.
                </div>
              )}
              <p className="text-slate-600">{cola.length} ficha(s) en espera</p>
              <button
                type="button"
                disabled={tieneTurnoActivo || sinLetrasAsignadas}
                onClick={() => void llamarSiguiente()}
                className="mt-4 rounded-xl bg-rose-600 px-6 py-3 text-lg font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Llamar siguiente ficha
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="absolute right-4 top-4 max-w-[14rem] text-right sm:max-w-xs">
                {turnoActual.estado === "LLAMADO_FACTURACION" && (
                  <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
                    Llamado en TV · Pendiente iniciar atención
                  </span>
                )}
                {turnoActual.estado === "EN_ATENCION_FACTURACION" && (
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
                  {turnoActual.paciente_cedula || "—"} · {turnoActual.prioridad_nombre}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {turnoActual.estado === "LLAMADO_FACTURACION" && (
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
                {turnoActual.estado === "EN_ATENCION_FACTURACION" && (
                  <button
                    type="button"
                    onClick={() => void handleFinalizarFacturacion()}
                    className="rounded-xl bg-[#E11D48] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-rose-700"
                  >
                    Finalizar facturación (Enviar a médico)
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-800">Cola en vivo</h2>
          <table className="mt-3 min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-2 py-2">#</th>
                <th className="px-2 py-2">Ficha</th>
                <th className="px-2 py-2">Prioridad</th>
                <th className="px-2 py-2">Paciente</th>
                <th className="px-2 py-2">Min. espera</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {cola.map((t, idx) => (
                <tr
                  key={t.id}
                  className={`transition-colors duration-500 ${
                    highlightedTurnoIds.has(t.id) ? "bg-rose-50" : ""
                  }`}
                >
                  <td className="px-2 py-2">{idx + 1}</td>
                  <td className="px-2 py-2 font-bold text-rose-600">{t.codigo_ficha}</td>
                  <td className="px-2 py-2">
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs text-rose-700">{t.prioridad_nombre}</span>
                  </td>
                  <td className="px-4 py-3.5 text-sm font-medium text-slate-700">
                    {t.paciente_cedula || "—"}
                  </td>
                  <td className="px-2 py-2 tabular-nums">{(t.minutos_espera ?? 0).toFixed(0)}</td>
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      disabled={tieneTurnoActivo || sinLetrasAsignadas}
                      title={
                        sinLetrasAsignadas
                          ? "Asigne letras a esta ventanilla en Administración"
                          : tieneTurnoActivo
                            ? "Gestiona el turno activo antes de llamar otro paciente"
                            : undefined
                      }
                      className={
                        tieneTurnoActivo || sinLetrasAsignadas
                          ? "cursor-not-allowed text-xs text-slate-300 pointer-events-none"
                          : "text-xs text-rose-600 underline hover:text-rose-700"
                      }
                      onClick={() => {
                        if (!cfg?.ventanillaId || tieneTurnoActivo || sinLetrasAsignadas) return;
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
              ))}
            </tbody>
          </table>
        </section>
      </main>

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
              <select
                className={`${inputClass} mt-1`}
                value={salaDestinoId}
                onChange={(e) => {
                  setSalaDestinoId(Number(e.target.value));
                  setVentanillaDestinoKey("");
                }}
              >
                {destinosReasignacion?.salas.map((s) => (
                  <option key={s.sala_id} value={s.sala_id}>
                    {s.sala_nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-3 block text-sm text-slate-600">
              Ventanilla destino
              <select
                className={`${inputClass} mt-1`}
                value={ventanillaDestinoKey}
                onChange={(e) => setVentanillaDestinoKey(e.target.value)}
              >
                <option value="cola">Cola general del piso / sala</option>
                {ventanillasDestinoFiltradas.map((v) => (
                  <option key={v.id} value={String(v.id)}>
                    Ventanilla {v.numero}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
      </Modal>
    </div>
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