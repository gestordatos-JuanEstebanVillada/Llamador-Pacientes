import { FormEvent, useMemo, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";

import { BrandLogo } from "../../components/BrandLogo";
import { MedicoAgendaHoyPanel } from "../../components/medico/MedicoAgendaHoyPanel";
import { MedicoTodayCallsPanel } from "../../components/medico/MedicoTodayCallsPanel";
import { loadMedicoConfig, loadStoredAuthSession } from "../../constants/storage";
import { useAuth } from "../../context/AuthContext";
import {
  MEDICO_NO_INTERNET_MSG,
  useMedicoSalaScreenStatus,
} from "../../hooks/useMedicoSalaScreenStatus";
import { useMedicoPresence } from "../../hooks/useMedicoPresence";
import { api } from "../../lib/api";

export default function MedicoCallPage() {
  const { token, rol, username, logout } = useAuth();
  const navigate = useNavigate();
  const cfg = loadMedicoConfig();
  const [paciente, setPaciente] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [callsRefreshKey, setCallsRefreshKey] = useState(0);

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

  if (!sessionToken) return <Navigate to="/login" replace />;
  if (rol !== "MEDICO" && rol !== "ADMIN") return <Navigate to="/login" replace />;
  if (!cfg) return <Navigate to="/medico/setup" replace />;

  const onCall = async (e: FormEvent) => {
    e.preventDefault();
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 relative">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex justify-between items-center shadow-sm">
        <div className="flex items-center gap-4">
          <BrandLogo className="h-10 w-auto" />
          <div>
            <h1 className="text-lg font-semibold text-slate-800">Panel Médico</h1>
            <p className="text-sm text-gray-500">{sessionUsername}</p>
          </div>
        </div>
        <div className="flex gap-3 text-sm items-center">
          {rol === "ADMIN" && (
            <Link to="/admin" className="text-rose-600 hover:text-rose-700 hover:underline">
              Admin
            </Link>
          )}
          <button type="button" onClick={logout} className="text-gray-500 hover:text-gray-800">
            Cerrar sesión
          </button>
        </div>
      </header>
      <button
        type="button"
        onClick={() => navigate("/medico/setup")}
        className="absolute top-20 right-4 text-xs text-gray-500 hover:text-rose-600 underline z-10"
      >
        Cambiar consultorio
      </button>

      <main className="max-w-6xl mx-auto p-6 pt-10">
        <p className="text-center text-sm text-gray-500 mb-2">
          {cfg.sedeNombre} · {cfg.salaNombre} · Consultorio {cfg.consultorioNumero}
        </p>
        <p
          className={`text-center text-xs mb-6 ${
            screenOnline ? "text-emerald-600" : "text-amber-700"
          }`}
        >
          {!browserOnline
            ? "Sin internet en este equipo"
            : screenOnline
              ? "Pantalla de sala conectada"
              : wsConnected
                ? "Pantalla de sala sin conexión (reconectando...)"
                : "Conectando con la pantalla de la sala..."}
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="min-w-0 lg:sticky lg:top-6">
            <MedicoAgendaHoyPanel
              token={sessionToken}
              username={sessionUsername}
              fetchEnabled={agendaFetchEnabled}
              refreshKey={callsRefreshKey}
              onSelectPatient={(nombre) => setPaciente(nombre)}
            />
          </div>

          <div className="flex flex-col gap-6 min-w-0">
            <form
              onSubmit={onCall}
              className="space-y-6 rounded-xl border border-gray-100 bg-white p-8 shadow-sm"
            >
              <label className="block text-sm text-slate-700">
                Nombre del paciente
                <input
                  className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-4 py-4 text-2xl text-slate-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/30 outline-none"
                  value={paciente}
                  onChange={(e) => setPaciente(e.target.value)}
                  autoFocus
                />
              </label>
              {error && <p className="text-sm text-red-600">{error}</p>}
              {message && <p className="text-sm text-rose-600">{message}</p>}
              <button
                type="submit"
                disabled={loading || !canCall}
                className="w-full rounded-lg bg-rose-600 py-5 text-xl font-bold text-white hover:bg-rose-700 disabled:opacity-60 transition-colors"
              >
                {loading ? "Enviando..." : "LLAMAR PACIENTE"}
              </button>
            </form>

            <MedicoTodayCallsPanel token={sessionToken} refreshKey={callsRefreshKey} />
          </div>
        </div>
      </main>
    </div>
  );
}