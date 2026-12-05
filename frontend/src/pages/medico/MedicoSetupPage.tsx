import { FormEvent, useEffect, useMemo, useState } from "react";
import { Building2, Layers, Stethoscope } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { BrandLogo } from "../../components/BrandLogo";
import { LocationSelect, type LocationSelectOption } from "../../components/ui/LocationSelect";
import {
  type MedicoStoredConfig,
  loadMedicoConfig,
  saveMedicoConfig,
} from "../../constants/storage";
import { useAuth } from "../../context/AuthContext";
import { api } from "../../lib/api";
import type { Consultorio, Sala, Sede } from "../../types";

export default function MedicoSetupPage() {
  const { token, rol, username, logout, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [salas, setSalas] = useState<Sala[]>([]);
  const [consultorios, setConsultorios] = useState<Consultorio[]>([]);
  const [sedeId, setSedeId] = useState<number | "">("");
  const [salaId, setSalaId] = useState<number | "">("");
  const [consultorioId, setConsultorioId] = useState<number | "">("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!token) return;
    api.getSedes(token).then(setSedes).catch(() => setError("No se pudieron cargar sedes"));
    const cfg = loadMedicoConfig();
    if (cfg) {
      setSedeId(cfg.sedeId);
      setSalaId(cfg.salaId);
      setConsultorioId(cfg.consultorioId);
    }
  }, [token]);

  useEffect(() => {
    if (!token || sedeId === "") {
      setSalas([]);
      return;
    }
    api.getSalas(token, sedeId).then(setSalas).catch(() => setError("No se pudieron cargar salas"));
  }, [token, sedeId]);

  useEffect(() => {
    if (!token || salaId === "") {
      setConsultorios([]);
      return;
    }
    api
      .getConsultorios(token, salaId)
      .then(setConsultorios)
      .catch(() => setError("Error consultorios"));
  }, [token, salaId]);

  const sedeOptions = useMemo<LocationSelectOption[]>(
    () => sedes.map((s) => ({ value: s.id, label: s.nombre })),
    [sedes],
  );

  const salaOptions = useMemo<LocationSelectOption[]>(
    () => salas.map((s) => ({ value: s.id, label: s.nombre })),
    [salas],
  );

  const consultorioOptions = useMemo<LocationSelectOption[]>(
    () =>
      consultorios.map((c) => {
        const label = `Consultorio ${c.numero}`;
        const desc = c.descripcion?.trim();
        return {
          value: c.id,
          label,
          subtitle: desc && desc !== c.numero ? desc : undefined,
          keywords: `${c.numero} ${desc ?? ""}`,
        };
      }),
    [consultorios],
  );

  const canSave = sedeId !== "" && salaId !== "" && consultorioId !== "";

  if (!isAuthenticated || !token) return <Navigate to="/login" replace />;
  if (rol !== "MEDICO" && rol !== "ADMIN") return <Navigate to="/login" replace />;

  const onSave = async (e: FormEvent) => {
    e.preventDefault();
    if (sedeId === "" || salaId === "" || consultorioId === "") {
      setError("Complete sede, sala y consultorio");
      return;
    }
    const sede = sedes.find((s) => s.id === sedeId);
    const sala = salas.find((s) => s.id === salaId);
    const consultorio = consultorios.find((c) => c.id === consultorioId);
    if (!sede || !sala || !consultorio) {
      setError("Selección inválida");
      return;
    }
    setSaving(true);
    const payload: MedicoStoredConfig = {
      sedeId: Number(sedeId),
      salaId: Number(salaId),
      consultorioId: Number(consultorioId),
      sedeNombre: sede.nombre,
      salaNombre: sala.nombre,
      consultorioNumero: consultorio.numero,
      ready: true,
    };
    saveMedicoConfig(payload);
    setSaving(false);
    navigate("/medico/call", { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex justify-between items-center shadow-sm">
        <div className="flex items-center gap-4">
          <BrandLogo className="h-10 w-auto" />
          <div>
            <h1 className="text-lg font-semibold text-slate-800">Configuración médico</h1>
            <p className="text-sm text-gray-500">{username}</p>
          </div>
        </div>
        <div className="flex gap-3 text-sm">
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
      <main className="max-w-xl mx-auto p-6">
        <form
          onSubmit={onSave}
          className="space-y-5 overflow-visible rounded-2xl border border-gray-200 bg-white p-6 shadow-lg"
        >
          <p className="text-sm text-gray-500">Seleccione su ubicación antes de llamar pacientes.</p>

          <LocationSelect
            label="Sede"
            icon={<Building2 className="h-4 w-4" aria-hidden />}
            placeholder="Seleccione una sede..."
            value={sedeId}
            options={sedeOptions}
            onChange={(next) => {
              setSedeId(next);
              setSalaId("");
              setConsultorioId("");
            }}
          />

          <LocationSelect
            label="Sala / Piso"
            icon={<Layers className="h-4 w-4" aria-hidden />}
            placeholder={
              sedeId === "" ? "Primero seleccione una sede" : "Seleccione una sala o piso..."
            }
            disabled={sedeId === ""}
            value={salaId}
            options={salaOptions}
            onChange={(next) => {
              setSalaId(next);
              setConsultorioId("");
            }}
          />

          <LocationSelect
            label="Consultorio"
            icon={<Stethoscope className="h-4 w-4" aria-hidden />}
            placeholder={
              salaId === "" ? "Primero seleccione una sala" : "Seleccione su consultorio..."
            }
            disabled={salaId === ""}
            value={consultorioId}
            options={consultorioOptions}
            onChange={setConsultorioId}
            searchThreshold={5}
          />

          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={saving || !canSave}
            className="w-full rounded-xl bg-[#E11D48] py-4 text-lg font-semibold text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Guardando..." : "Guardar configuración"}
          </button>
        </form>
      </main>
    </div>
  );
}