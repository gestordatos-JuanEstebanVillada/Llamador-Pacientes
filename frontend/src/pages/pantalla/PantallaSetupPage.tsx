import { FormEvent, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";

import { BrandLogo } from "../../components/BrandLogo";
import { CustomSelect } from "../../components/ui/CustomSelect";
import {
  type PantallaModoVisualizacion,
  type PantallaStoredConfig,
  loadPantallaConfig,
  savePantallaModoLocal,
  savePantallaConfig,
} from "../../constants/storage";
import { useAuth } from "../../context/AuthContext";
import { api } from "../../lib/api";
import type { Sala, Sede } from "../../types";

const MODO_OPCIONES: { value: PantallaModoVisualizacion; label: string }[] = [
  { value: "LLAMADOR", label: "Llamador (consulta médica)" },
  { value: "DIGITURNO", label: "Digiturno (fichas a ventanilla)" },
  { value: "AMBOS", label: "Ambos (médico + facturación)" },
];

export default function PantallaSetupPage() {
  const { token, rol, username, logout, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [salas, setSalas] = useState<Sala[]>([]);
  const [sedeId, setSedeId] = useState<number | "">("");
  const [salaId, setSalaId] = useState<number | "">("");
  const [modoVisualizacion, setModoVisualizacion] = useState<PantallaModoVisualizacion>("LLAMADOR");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!token) return;
    api
      .getSedes(token)
      .then((rows) => setSedes(rows as Sede[]))
      .catch(() => setError("No se pudieron cargar sedes"));
    const cfg = loadPantallaConfig();
    if (cfg) {
      setSedeId(cfg.sedeId);
      setSalaId(cfg.salaId);
      if (cfg.modoVisualizacion) setModoVisualizacion(cfg.modoVisualizacion);
    }
  }, [token]);

  useEffect(() => {
    if (!token || sedeId === "") {
      setSalas([]);
      return;
    }
    api
      .getSalas(token, sedeId)
      .then((rows) => setSalas(rows as Sala[]))
      .catch(() => setError("No se pudieron cargar salas"));
  }, [token, sedeId]);

  const sedeOptions = useMemo(
    () => sedes.map((s) => ({ value: s.id, label: s.nombre })),
    [sedes],
  );

  const salaOptions = useMemo(
    () => [
      ...(sedeId !== "" ? [{ value: "", label: "Seleccione una sala o piso..." }] : []),
      ...salas.map((s) => ({ value: s.id, label: s.nombre })),
    ],
    [salas, sedeId],
  );

  const canStart = sedeId !== "" && salaId !== "";

  if (!isAuthenticated || !token) return <Navigate to="/login" replace />;
  if (rol !== "PANTALLA" && rol !== "ADMIN") return <Navigate to="/login" replace />;

  const onStart = async (e: FormEvent) => {
    e.preventDefault();
    if (sedeId === "" || salaId === "") {
      setError("Seleccione sede y sala");
      return;
    }
    const sede = sedes.find((s) => s.id === sedeId);
    const sala = salas.find((s) => s.id === salaId);
    if (!sede || !sala) {
      setError("Selección inválida");
      return;
    }
    setSaving(true);
    try {
      const ctx = new AudioContext();
      await ctx.resume();
      const payload: PantallaStoredConfig = {
        sedeId: Number(sedeId),
        salaId: Number(salaId),
        sedeNombre: sede.nombre,
        salaNombre: sala.nombre,
        modoVisualizacion,
        ready: true,
      };
      savePantallaConfig(payload);
      savePantallaModoLocal(Number(salaId), modoVisualizacion);
      navigate("/pantalla/view", { replace: true });
    } catch {
      setError("No se pudo habilitar el audio. Intente de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-rose-50 via-white to-rose-100 text-slate-800 flex flex-col">
      <header className="bg-white/80 border-b border-gray-200 px-6 py-4 flex justify-between items-center">
        <div className="flex items-center gap-4">
          <BrandLogo className="h-10 w-auto" />
          <div>
            <h1 className="text-lg font-semibold text-slate-800">Configuración de pantalla</h1>
            <p className="text-sm text-gray-500">{username}</p>
          </div>
        </div>
        <button type="button" onClick={logout} className="text-sm text-gray-500 hover:text-gray-800">
          Cerrar sesión
        </button>
      </header>
      <main className="flex-1 flex items-center justify-center p-6">
        <form
          onSubmit={onStart}
          className="w-full max-w-md space-y-5 overflow-visible rounded-2xl border border-gray-200 bg-white p-8 shadow-lg"
        >
          <p className="text-sm text-gray-500">
            Elija la sede y sala que mostrará esta pantalla. Al iniciar se habilitará el audio.
          </p>

          <label className="block text-sm font-medium text-slate-700">
            Sede
            <CustomSelect
              className="mt-1"
              value={sedeId}
              placeholder="Seleccione una sede..."
              searchable
              options={[
                { value: "", label: "Seleccione una sede..." },
                ...sedeOptions,
              ]}
              onChange={(v) => {
                setSedeId(v === "" ? "" : Number(v));
                setSalaId("");
              }}
            />
          </label>

          <label className="block text-sm font-medium text-slate-700">
            Sala
            <CustomSelect
              className="mt-1"
              value={salaId}
              disabled={sedeId === ""}
              placeholder={
                sedeId === "" ? "Primero seleccione una sede" : "Seleccione una sala o piso..."
              }
              searchable
              options={salaOptions}
              onChange={(v) => setSalaId(v === "" ? "" : Number(v))}
            />
          </label>

          <label className="block text-sm font-medium text-slate-700">
            Modo de visualización en esta TV
            <CustomSelect
              className="mt-1"
              value={modoVisualizacion}
              options={MODO_OPCIONES}
              onChange={(v) => setModoVisualizacion(v as PantallaModoVisualizacion)}
            />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={saving || !canStart}
            className="w-full rounded-xl bg-[#E11D48] py-4 text-lg font-semibold text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Iniciando..." : "Iniciar pantalla"}
          </button>
        </form>
      </main>
    </div>
  );
}