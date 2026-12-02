import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Loader2, RefreshCw } from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import toast from "react-hot-toast";

import { BrandLogo } from "../../components/BrandLogo";
import { Modal } from "../../components/admin/Modal";
import {
  clearRecepcionConfig,
  loadRecepcionConfig,
  saveRecepcionConfig,
  type RecepcionStoredConfig,
} from "../../constants/storage";
import { useAuth } from "../../context/AuthContext";
import { useDigiturnoColaWs } from "../../hooks/useDigiturnoColaWs";
import { api } from "../../lib/api";
import { formatDigiturnoTimeBogota, todayIsoBogota } from "../../lib/dateBogota";
import type {
  DigiturnoLetra,
  DigiturnoPrioridad,
  DigiturnoTurno,
  PacienteDigiturnoConsulta,
  Sede,
  Sala,
} from "../../types";

const ITEMS_PER_PAGE = 10;

function formatHoyCorto(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `Hoy · ${d}/${m}/${y}`;
}

const inputClass =
  "w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100";

export default function RecepcionPage() {
  const { token, username, rol, logout, isAuthenticated } = useAuth();
  const userKey = username ?? "";

  const [sedes, setSedes] = useState<Sede[]>([]);
  const [salas, setSalas] = useState<Sala[]>([]);
  const [isConfigured, setIsConfigured] = useState(false);
  const [cfg, setCfg] = useState<RecepcionStoredConfig | null>(null);
  const [validatingSession, setValidatingSession] = useState(true);

  const [draftSedeId, setDraftSedeId] = useState<number | "">("");
  const [draftSalaId, setDraftSalaId] = useState<number | "">("");
  const [savingPuesto, setSavingPuesto] = useState(false);

  const [letras, setLetras] = useState<DigiturnoLetra[]>([]);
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
  const [turnos, setTurnos] = useState<DigiturnoTurno[]>([]);
  const [isFichasOpen, setIsFichasOpen] = useState(false);
  const [fichasLoading, setFichasLoading] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [totalFichasHoy, setTotalFichasHoy] = useState(0);
  const isFichasOpenRef = useRef(false);
  const [busqueda, setBusqueda] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState("");
  const [ticket, setTicket] = useState<DigiturnoTurno | null>(null);
  const [reasignar, setReasignar] = useState<DigiturnoTurno | null>(null);
  const [nuevaLetra, setNuevaLetra] = useState<number | "">("");
  const [nuevaPrioridad, setNuevaPrioridad] = useState<number | "">("");

  useEffect(() => {
    if (!token) return;
    void api.getSedes(token).then((rows) => {
      const list = (rows as Sede[]).filter((s) => s.activo);
      setSedes(list);
      setDraftSedeId((prev) => (prev === "" && list.length === 1 ? list[0].id : prev));
    });
  }, [token]);

  useEffect(() => {
    if (!token || draftSedeId === "") {
      setSalas([]);
      return;
    }
    void api.getSalas(token, Number(draftSedeId)).then((rows) => {
      setSalas((rows as Sala[]).filter((s) => s.activo));
    });
  }, [token, draftSedeId]);

  useEffect(() => {
    if (!token || !userKey || sedes.length === 0) {
      if (!userKey) setValidatingSession(false);
      return;
    }

    const stored = loadRecepcionConfig(userKey);
    if (!stored) {
      setValidatingSession(false);
      return;
    }

    const sede = sedes.find((s) => s.id === stored.sedeId);
    if (!sede) {
      clearRecepcionConfig(userKey);
      setValidatingSession(false);
      return;
    }

    void (async () => {
      try {
        const salasRows = (await api.getSalas(token, sede.id)) as Sala[];
        const salasActivas = salasRows.filter((s) => s.activo && s.sede_id === sede.id);
        const sala = salasActivas.find((s) => s.id === stored.salaId);
        if (!sala) {
          clearRecepcionConfig(userKey);
          return;
        }
        const hydrated: RecepcionStoredConfig = {
          sedeId: sede.id,
          salaId: sala.id,
          sedeNombre: sede.nombre,
          salaNombre: sala.nombre,
          configured: true,
        };
        saveRecepcionConfig(hydrated, userKey);
        setCfg(hydrated);
        setIsConfigured(true);
        setDraftSedeId(sede.id);
        setDraftSalaId(sala.id);
      } finally {
        setValidatingSession(false);
      }
    })();
  }, [token, userKey, sedes]);

  useEffect(() => {
    if (!token || !isConfigured || !cfg?.sedeId) return;
    void api.digiturno.listLetras(token, { soloActivas: true }).then(setLetras);
    void api.digiturno.listPrioridades(token, true).then(setPrioridades);
  }, [token, isConfigured, cfg?.sedeId]);

  const refreshFichasBadgeOnly = useCallback(async () => {
    if (!token || !isConfigured || !cfg) return;
    try {
      const rows = await api.digiturno.listTurnosHoy(token, { salaId: cfg.salaId });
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
        salaId: cfg.salaId,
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

  useDigiturnoColaWs(
    isConfigured ? (cfg?.salaId ?? null) : null,
    token,
    () => {
      if (isFichasOpenRef.current) void fetchFichasHoy();
      else {
        setNeedsRefresh(true);
        void refreshFichasBadgeOnly();
      }
    },
    isConfigured,
  );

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

  const letrasFiltradas = useMemo(() => {
    const q = epsFiltro.trim().toLowerCase();
    if (!q) return letras;
    return letras.filter(
      (l) => l.letra.toLowerCase().includes(q) || l.nombre_eps.toLowerCase().includes(q),
    );
  }, [letras, epsFiltro]);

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

  if (!isAuthenticated || !token) return <Navigate to="/login" replace />;

  if (validatingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        Cargando puesto de recepción…
      </div>
    );
  }

  const onSedeChange = (sedeId: number) => {
    setDraftSedeId(sedeId);
    setDraftSalaId("");
  };

  const guardarYContinuar = () => {
    if (draftSedeId === "" || draftSalaId === "" || !userKey) return;
    const sede = sedes.find((s) => s.id === draftSedeId);
    const sala = salas.find((s) => s.id === draftSalaId);
    if (!sede || !sala) return;

    setSavingPuesto(true);
    try {
      const next: RecepcionStoredConfig = {
        sedeId: sede.id,
        salaId: sala.id,
        sedeNombre: sede.nombre,
        salaNombre: sala.nombre,
        configured: true,
      };
      saveRecepcionConfig(next, userKey);
      setCfg(next);
      setIsConfigured(true);
      toast.success("Puesto de recepción guardado");
    } finally {
      setSavingPuesto(false);
    }
  };

  const cambiarSedeSala = () => {
    if (cfg) {
      setDraftSedeId(cfg.sedeId);
      setDraftSalaId(cfg.salaId);
    }
    setIsConfigured(false);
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
    if (!cfg || !letraId || !prioridadId) {
      toast.error("Complete EPS y prioridad");
      return;
    }
    if (!cedula.trim()) {
      toast.error("Ingrese la cédula del paciente");
      return;
    }
    try {
      const turno = await api.digiturno.emitirTurno(token, {
        sede_id: cfg.sedeId,
        sala_id: cfg.salaId,
        letra_id: letraId,
        prioridad_id: prioridadId,
        paciente_cedula: cedula.trim(),
        paciente_nombre: pacienteNombreDetectado,
      });
      setTicket(turno);
      toast.success(`Ficha generada: ${turno.codigo_ficha}`, { duration: 5_000 });
      setCedula("");
      setPacienteNombreDetectado(null);
      setConsultaCncit(null);
      setLetraId(null);
      if (prioridadDefault) setPrioridadId(prioridadDefault.id);
      setCurrentPage(1);
      setTotalFichasHoy((n) => n + 1);
      if (isFichasOpen) await fetchFichasHoy();
      else setNeedsRefresh(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo generar la ficha");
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
    const canSave = draftSedeId !== "" && draftSalaId !== "" && !savingPuesto;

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
              <button type="button" onClick={logout} className="rounded-xl border border-gray-200 px-3 py-2 hover:bg-slate-50">
                Cerrar sesión
              </button>
            </div>
          </div>
        </header>

        <div className="flex flex-1 flex-col items-center justify-center px-4 py-8">
          <div className="my-auto w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
            <h1 className="text-xl font-semibold text-slate-900">Configuración de Puesto · Recepción</h1>
            <p className="mt-2 text-sm text-slate-500">
              Selecciona la sede y el piso o sala desde donde vas a generar fichas.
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
                onChange={(e) => setDraftSalaId(Number(e.target.value))}
              >
                <option value="">Selecciona piso o sala…</option>
                {salas.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </label>

            {draftSedeId !== "" && salas.length === 0 && (
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                No hay pisos o salas activas configuradas en esta sede.
              </p>
            )}

            <button
              type="button"
              disabled={!canSave || salas.length === 0}
              onClick={guardarYContinuar}
              className="mt-8 w-full rounded-xl bg-rose-600 py-3 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {savingPuesto ? "Guardando…" : "Guardar y Continuar"}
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
                  {cfg.sedeNombre} · {cfg.salaNombre}
                </p>
              )}
              <p className="text-xs text-slate-500">{username}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <button
              type="button"
              onClick={cambiarSedeSala}
              className="rounded-xl border border-gray-200 px-3 py-2 hover:border-rose-200 hover:text-rose-600"
            >
              Cambiar sede / sala
            </button>
            {rol === "ADMIN" && (
              <Link to="/admin" className="rounded-xl border border-gray-200 px-3 py-2 text-rose-600 hover:bg-rose-50">
                ← Volver a Admin
              </Link>
            )}
            <button type="button" onClick={logout} className="rounded-xl border border-gray-200 px-3 py-2 hover:bg-slate-50">
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      {cfg && (
        <div className="mx-auto flex max-w-7xl flex-col gap-6 p-4">
          <section className="w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-800">Emisión de ficha</h2>
            <form className="mt-5 space-y-5" onSubmit={generarFicha}>
              <FieldBlock label="Prioridad">
                <div className="mt-2 flex flex-wrap gap-2">
                  {prioridades.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPrioridadId(p.id)}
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
              </FieldBlock>

              <label className="block text-sm font-medium text-slate-700">
                Cédula del paciente
                <CedulaInput
                  value={cedula}
                  onChange={onCedulaChange}
                  loading={consultandoCedula}
                  onConsultar={() => void consultarCedula()}
                />
              </label>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-700">EPS / Letra</span>
                  {letras.length > 8 && (
                    <input
                      type="search"
                      className="w-full max-w-xs rounded-lg border border-gray-200 px-3 py-1.5 text-sm shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
                      placeholder="Filtrar EPS o letra…"
                      value={epsFiltro}
                      onChange={(e) => setEpsFiltro(e.target.value)}
                    />
                  )}
                </div>
                <div className="mt-3 grid max-h-[340px] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                  {letrasFiltradas.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setLetraId(l.id)}
                      className={`rounded-xl border px-3 py-3 text-left transition-colors ${
                        letraId === l.id ? "border-rose-400 bg-rose-50" : "border-gray-200 hover:border-rose-200"
                      }`}
                    >
                      <span className="text-xl font-black text-rose-600">{l.letra}</span>
                      <p className="truncate text-sm text-slate-600" title={l.nombre_eps}>
                        {l.nombre_eps}
                      </p>
                    </button>
                  ))}
                </div>
                {letrasFiltradas.length === 0 && (
                  <p className="mt-2 text-sm text-slate-500">Ninguna EPS coincide con el filtro.</p>
                )}
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-[#E11D48] py-3.5 text-base font-semibold text-white hover:bg-rose-700"
              >
                Generar ficha
              </button>
            </form>
          </section>

          <section className="w-full overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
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
                          <input
                            className={`${inputClass} sm:min-w-[220px]`}
                            placeholder="Buscar cédula, nombre o ficha"
                            value={busqueda}
                            onChange={(e) => setBusqueda(e.target.value)}
                          />
                          <select
                            className={`${inputClass} sm:min-w-[180px]`}
                            value={estadoFiltro}
                            onChange={(e) => setEstadoFiltro(e.target.value)}
                          >
                            <option value="">Todos los estados</option>
                            <option value="EN_ESPERA_FACTURACION">En espera facturación</option>
                            <option value="LLAMADO_FACTURACION">Llamado</option>
                            <option value="FINALIZADO">Finalizado</option>
                          </select>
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
                                    <th className="whitespace-nowrap px-4 py-3">EPS</th>
                                    <th className="whitespace-nowrap px-4 py-3">Prioridad</th>
                                    <th className="whitespace-nowrap px-4 py-3">Hora</th>
                                    <th className="whitespace-nowrap px-4 py-3">Estado</th>
                                    <th className="whitespace-nowrap px-4 py-3">Acciones</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                  {fichasPaginadas.length === 0 ? (
                                    <tr>
                                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                                        Ningún resultado con los filtros actuales.
                                      </td>
                                    </tr>
                                  ) : (
                                    fichasPaginadas.map((t) => (
                                      <tr key={t.id} className="hover:bg-slate-50/80">
                                        <td className="whitespace-nowrap px-4 py-3 font-bold text-rose-600">
                                          {t.codigo_ficha}
                                        </td>
                                        <td className="px-4 py-3">
                                          <h4 className="font-medium text-slate-800">{t.paciente_nombre ?? "—"}</h4>
                                          <div className="text-xs text-slate-500">{t.paciente_cedula ?? "—"}</div>
                                        </td>
                                        <td className="px-4 py-3 text-slate-700">{t.nombre_eps}</td>
                                        <td className="px-4 py-3 text-slate-600">{t.prioridad_nombre}</td>
                                        <td className="whitespace-nowrap px-4 py-3">
                                          {formatDigiturnoTimeBogota(t.fecha_recepcion)}
                                        </td>
                                        <td className="px-4 py-3 text-xs text-slate-600">{t.estado}</td>
                                        <td className="px-4 py-3">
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
                                        </td>
                                      </tr>
                                    ))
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
        <CncitPacienteModal
          data={consultaCncit}
          onClose={() => setConsultaCncit(null)}
          onContinue={() => setConsultaCncit(null)}
        />
      )}

      <Modal open={!!ticket} title="Ficha generada" onClose={() => setTicket(null)} onSubmit={(e) => { e.preventDefault(); setTicket(null); }} submitLabel="Listo">
        {ticket && (
          <div className="ticket-print text-center">
            <p className="text-sm text-slate-500">Su turno</p>
            <p className="text-5xl font-black text-rose-600">{ticket.codigo_ficha}</p>
            <p className="mt-2 text-slate-700">{ticket.nombre_eps}</p>
            <p className="text-sm text-slate-500">{ticket.prioridad_nombre}</p>
            <button type="button" className="mt-4 rounded-xl border border-gray-200 px-4 py-2 text-sm" onClick={() => window.print()}>
              Imprimir ticket
            </button>
          </div>
        )}
      </Modal>

      <Modal open={!!reasignar} title="Reasignar EPS / Prioridad" onClose={() => setReasignar(null)} onSubmit={submitReasignar} submitLabel="Guardar">
        <label className="text-sm text-slate-600">
          Nueva letra / EPS
          <select className={inputClass} value={nuevaLetra} onChange={(e) => setNuevaLetra(Number(e.target.value))}>
            {letras.map((l) => (
              <option key={l.id} value={l.id}>
                {l.letra} — {l.nombre_eps}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-slate-600">
          Prioridad
          <select className={inputClass} value={nuevaPrioridad} onChange={(e) => setNuevaPrioridad(Number(e.target.value))}>
            {prioridades.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </label>
      </Modal>

      <style>{`
        @media print {
          body * { visibility: hidden; }
          .ticket-print, .ticket-print * { visibility: visible; }
          .ticket-print { position: absolute; left: 0; top: 0; width: 100%; padding: 2rem; }
        }
      `}</style>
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

function formatoSexo(sexo: string | null | undefined): string {
  const s = (sexo ?? "").trim().toUpperCase();
  if (s === "F") return "Femenino";
  if (s === "M") return "Masculino";
  if (!s) return "—";
  return sexo!.trim();
}

function etiquetaEstadoCita(estado: string | null | undefined): string {
  const e = (estado ?? "").trim().toUpperCase();
  if (e === "P") return "Programada";
  if (e === "T") return "Confirmada";
  return estado?.trim() || "—";
}

function CncitPacienteModal({
  data,
  onClose,
  onContinue,
}: {
  data: PacienteDigiturnoConsulta;
  onClose: () => void;
  onContinue: () => void;
}) {
  const nombre = (data.paciente_nombre ?? data.nombre_completo ?? "").trim() || "—";
  const tipoDoc = (data.tipo_documento ?? "CC").trim();
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cncit-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="flex gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-lg text-emerald-600">
              ✓
            </span>
            <div>
              <h3 id="cncit-modal-title" className="text-base font-semibold text-slate-900">
                Paciente encontrado en agenda (CNCIT)
              </h3>
              <p className="text-xs text-slate-500">Verifique los datos antes de generar la ficha.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>
        <div className="space-y-4 px-5 py-4">
          <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Datos del paciente</p>
            <p className="mt-2 text-lg font-semibold text-slate-900">{nombre}</p>
            <p className="mt-1 text-slate-700">
              <span className="font-medium">{tipoDoc}</span>{" "}
              <span className="font-mono">{data.cedula}</span>
            </p>
            <p className="mt-1 text-slate-600">Sexo: {formatoSexo(data.sexo)}</p>
          </div>
          {data.citas.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Citas programadas hoy
              </p>
              <ul className="max-h-56 space-y-3 overflow-y-auto">
                {data.citas.map((c, i) => (
                  <li
                    key={`${c.hora}-${c.medico ?? ""}-${i}`}
                    className="rounded-xl border border-rose-100 bg-rose-50/40 px-4 py-3 text-sm"
                  >
                    <span className="inline-flex rounded-full bg-[#E11D48] px-3 py-1 text-sm font-bold text-white">
                      Hora de cita: {c.hora || "—"}
                    </span>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <span className="rounded-md bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
                        {etiquetaEstadoCita(c.estado)}
                      </span>
                      {c.especialidad && (
                        <span className="rounded-md bg-white px-2 py-0.5 text-xs text-slate-600 ring-1 ring-slate-200">
                          Esp. {c.especialidad}
                        </span>
                      )}
                      {c.medico && (
                        <span className="rounded-md bg-white px-2 py-0.5 text-xs text-slate-600 ring-1 ring-slate-200">
                          Médico {c.medico}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="border-t border-gray-100 px-5 py-4">
          <button
            type="button"
            onClick={onContinue}
            className="w-full rounded-xl bg-[#E11D48] py-3 font-semibold text-white hover:bg-rose-700"
          >
            Aceptar y continuar
          </button>
        </div>
      </div>
    </div>
  );
}