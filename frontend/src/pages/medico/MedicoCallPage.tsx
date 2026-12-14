import { FormEvent, useCallback, useMemo, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { Navigate, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";

import {
  InteractiveGuideSwitch,
  type GuideMenuItem,
  type GuideStepItem,
} from "../../components/InteractiveGuideSwitch";
import { MedicoPanelHeader } from "../../components/medico/MedicoPanelHeader";
import { MedicoAgendaHoyPanel } from "../../components/medico/MedicoAgendaHoyPanel";
import { MedicoTodayCallsPanel } from "../../components/medico/MedicoTodayCallsPanel";
import { loadMedicoConfig, loadStoredAuthSession } from "../../constants/storage";
import { useAuth } from "../../context/AuthContext";
import { useMedicoNombre } from "../../hooks/useMedicoNombre";
import {
  MEDICO_NO_INTERNET_MSG,
  useMedicoSalaScreenStatus,
} from "../../hooks/useMedicoSalaScreenStatus";
import { useMedicoPresence } from "../../hooks/useMedicoPresence";
import { api } from "../../lib/api";

const MEDICO_GUIDE_MENU: GuideMenuItem[] = [
  { id: "pantalla", title: "Estado de pantalla y ubicación de sala", startStepIndex: 0 },
  { id: "consultorio", title: "Cómo cambiar de consultorio", startStepIndex: 1 },
  { id: "citas", title: "Revisar Citas agendadas hoy", startStepIndex: 2 },
  { id: "llamar", title: "Cómo llamar a un paciente", startStepIndex: 3 },
  { id: "atendidos", title: "Consultar Pacientes atendidos hoy", startStepIndex: 4 },
];

function buildMedicoGuideSteps(handlers: {
  abrirCitas: () => void;
  abrirAtendidos: () => void;
}): GuideStepItem[] {
  const bloqueaClic = true;
  return [
    {
      id: "estado-pantalla",
      title: "Estado de pantalla y ubicación",
      element: '[data-tour="medico-estado-pantalla"]',
      disableActiveInteraction: bloqueaClic,
      popover: {
        title: "Pantalla de sala y ubicación",
        description:
          "Aquí ves tu sede, piso y consultorio actual junto al estado de conexión con el televisor de la sala. Si aparece 'Pantalla de sala conectada' en verde, los llamados se ven y escuchan en sala; si la pantalla de TV no está abierta o pierde conexión, cambiará a 'Pantalla de sala sin conexión (reconectando...)' hasta restablecerse.",
        side: "bottom",
        align: "center",
      },
    },
    {
      id: "cambiar-consultorio",
      title: "Cambiar consultorio",
      element: '[data-tour="medico-cambiar-consultorio"]',
      disableActiveInteraction: bloqueaClic,
      popover: {
        title: "Cambiar de consultorio",
        description:
          "Si te trasladas de consultorio, piso o sede, haz clic aquí para liberar tu puesto actual y seleccionar la nueva ubicación sin cerrar tu sesión.",
        side: "bottom",
        align: "end",
      },
    },
    {
      id: "citas-hoy",
      title: "Citas agendadas hoy",
      element: '[data-tour="medico-citas-hoy"]',
      disableActiveInteraction: bloqueaClic,
      waitForElement: 300,
      onHighlightStarted: handlers.abrirCitas,
      popover: {
        title: "Citas agendadas hoy",
        description:
          "Al desplegar esta tarjeta visualizas toda tu agenda del día traída directamente desde Consulta Externa en la aplicación Servinte. Puedes actualizar la lista con el botón de recarga o hacer clic sobre un paciente para cargar su nombre automáticamente.",
        side: "right",
      },
    },
    {
      id: "llamar-paciente",
      title: "Llamar paciente",
      element: '[data-tour="medico-llamar-paciente"]',
      disableActiveInteraction: bloqueaClic,
      popover: {
        title: "Llamar a un paciente",
        description:
          "Escribe el nombre completo del paciente (o selecciónalo desde tu agenda) y presiona 'LLAMAR PACIENTE'. El sistema lo anunciará por voz y lo mostrará en la pantalla de sala indicándole que pase a tu consultorio.",
        side: "left",
      },
    },
    {
      id: "atendidos-hoy",
      title: "Pacientes atendidos hoy",
      element: '[data-tour="medico-atendidos-hoy"]',
      disableActiveInteraction: bloqueaClic,
      waitForElement: 300,
      onHighlightStarted: handlers.abrirAtendidos,
      popover: {
        title: "Pacientes atendidos hoy",
        description:
          "Despliega esta sección para ver el historial de todos los pacientes que ya llamaste durante el día, con la hora del llamado y la opción de volver a llamarlos si es necesario.",
        side: "top",
      },
    },
  ];
}

export default function MedicoCallPage() {
  const { token, rol, username, logout } = useAuth();
  const medicoNombre = useMedicoNombre();
  const navigate = useNavigate();
  const cfg = loadMedicoConfig();
  const [paciente, setPaciente] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [callsRefreshKey, setCallsRefreshKey] = useState(0);
  const [citasAbiertas, setCitasAbiertas] = useState(false);
  const [atendidosAbiertos, setAtendidosAbiertos] = useState(false);
  const [guiaTourActiva, setGuiaTourActiva] = useState(false);
  const citasAbiertoPrevRef = useRef(false);
  const atendidosAbiertoPrevRef = useRef(false);
  const citasAbiertasRef = useRef(citasAbiertas);
  const atendidosAbiertosRef = useRef(atendidosAbiertos);
  citasAbiertasRef.current = citasAbiertas;
  atendidosAbiertosRef.current = atendidosAbiertos;

  const sessionToken = useMemo(
    () => token ?? loadStoredAuthSession()?.token ?? null,
    [token],
  );

  const sessionUsername = useMemo(
    () => username ?? loadStoredAuthSession()?.username ?? null,
    [username],
  );

  const { screenOnline, browserOnline, canCall, wsConnected } = useMedicoSalaScreenStatus({
    salaId: cfg?.salaId ?? 0,
    token: sessionToken ?? "",
    enabled: Boolean(sessionToken && cfg?.salaId),
  });

  const presenceReady = Boolean(sessionToken && cfg?.sedeId && cfg?.salaId && cfg?.consultorioId);
  useMedicoPresence(
    sessionToken,
    cfg
      ? { sedeId: cfg.sedeId, salaId: cfg.salaId, consultorioId: cfg.consultorioId }
      : null,
    presenceReady,
  );

  const limpiarGuiaMedicoUi = useCallback(() => {
    setGuiaTourActiva(false);
    setCitasAbiertas(citasAbiertoPrevRef.current);
    setAtendidosAbiertos(atendidosAbiertoPrevRef.current);
  }, []);

  const medicoGuideSteps = useMemo(
    () =>
      buildMedicoGuideSteps({
        abrirCitas: () => setCitasAbiertas(true),
        abrirAtendidos: () => setAtendidosAbiertos(true),
      }),
    [],
  );

  const iniciarGuiaMedico = useCallback(() => {
    citasAbiertoPrevRef.current = citasAbiertasRef.current;
    atendidosAbiertoPrevRef.current = atendidosAbiertosRef.current;
    setGuiaTourActiva(true);
  }, []);

  if (!sessionToken) return <Navigate to="/login" replace />;
  if (rol !== "MEDICO" && rol !== "ADMIN") return <Navigate to="/login" replace />;
  if (!cfg) return <Navigate to="/medico/setup" replace />;

  const onCall = async (e: FormEvent) => {
    e.preventDefault();
    if (guiaTourActiva) return;
    setError(null);
    setMessage(null);
    const nombre = paciente.trim();
    if (!nombre) {
      setError("Escriba el nombre del paciente");
      return;
    }
    if (!browserOnline || !screenOnline) {
      const msg = MEDICO_NO_INTERNET_MSG;
      setError(msg);
      toast.error(msg);
      return;
    }
    setLoading(true);
    try {
      const res = await api.createCall(sessionToken, cfg.consultorioId, nombre);
      setMessage(`Llamada enviada: ${res.paciente_nombre} → consultorio ${res.consultorio_numero}`);
      setPaciente("");
      setCallsRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al llamar");
    } finally {
      setLoading(false);
    }
  };

  const agendaFetchEnabled = rol === "MEDICO";
  const ubicacionLabel = `${cfg.sedeNombre} · ${cfg.salaNombre} · Consultorio ${cfg.consultorioNumero}`;

  const pantallaEstadoTexto = !browserOnline
    ? "Sin internet en este equipo"
    : screenOnline
      ? "Pantalla de sala conectada"
      : wsConnected
        ? "Pantalla de sala sin conexión (reconectando...)"
        : "Conectando con la pantalla de la sala...";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 relative">
      <MedicoPanelHeader
        title="Panel Médico"
        medicoNombre={medicoNombre}
        username={sessionUsername}
        rol={rol}
        onLogout={logout}
        headerEnd={
          <InteractiveGuideSwitch
            steps={medicoGuideSteps}
            menuItems={MEDICO_GUIDE_MENU}
            onTourStart={iniciarGuiaMedico}
            onTourEnd={limpiarGuiaMedicoUi}
          />
        }
      />
      <button
        type="button"
        data-tour="medico-cambiar-consultorio"
        onClick={() => {
          if (guiaTourActiva) return;
          navigate("/medico/setup");
        }}
        className="absolute top-20 right-4 text-xs text-gray-500 hover:text-rose-600 underline z-10"
      >
        Cambiar consultorio
      </button>

      <main className="max-w-6xl mx-auto p-6 pt-10">
        <div
          data-tour="medico-estado-pantalla"
          className="mb-6 flex flex-wrap items-center justify-center gap-2 text-xs"
        >
          <span
            className={
              !browserOnline
                ? "font-medium text-amber-700"
                : screenOnline
                  ? "font-medium text-emerald-600"
                  : "font-medium text-amber-700"
            }
          >
            {pantallaEstadoTexto}
          </span>
          <span className="text-slate-300" aria-hidden>
            ·
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-slate-500">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
            {ubicacionLabel}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="min-w-0 lg:sticky lg:top-6" data-tour="medico-citas-hoy">
            <MedicoAgendaHoyPanel
              token={sessionToken}
              username={sessionUsername}
              fetchEnabled={agendaFetchEnabled}
              refreshKey={callsRefreshKey}
              expanded={citasAbiertas}
              onExpandedChange={setCitasAbiertas}
              onSelectPatient={(nombre) => {
                if (guiaTourActiva) return;
                setPaciente(nombre);
              }}
            />
          </div>

          <div className="flex flex-col gap-6 min-w-0">
            <form
              data-tour="medico-llamar-paciente"
              onSubmit={onCall}
              className="space-y-6 rounded-xl border border-gray-100 bg-white p-8 shadow-sm"
            >
              <label className="block text-sm text-slate-700">
                Nombre del paciente
                <input
                  className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-4 py-4 text-2xl text-slate-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/30 outline-none"
                  value={paciente}
                  onChange={(e) => {
                    if (guiaTourActiva) return;
                    setPaciente(e.target.value);
                  }}
                  readOnly={guiaTourActiva}
                  autoFocus
                />
              </label>
              {error && <p className="text-sm text-red-600">{error}</p>}
              {message && <p className="text-sm text-rose-600">{message}</p>}
              <button
                type="submit"
                disabled={loading || !canCall || guiaTourActiva}
                className="w-full rounded-lg bg-rose-600 py-5 text-xl font-bold text-white hover:bg-rose-700 disabled:opacity-60 transition-colors"
              >
                {loading ? "Enviando..." : "LLAMAR PACIENTE"}
              </button>
            </form>

            <div data-tour="medico-atendidos-hoy">
              <MedicoTodayCallsPanel
                token={sessionToken}
                refreshKey={callsRefreshKey}
                expanded={atendidosAbiertos}
                onExpandedChange={setAtendidosAbiertos}
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}