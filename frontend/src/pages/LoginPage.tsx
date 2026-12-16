import { FormEvent, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Navigate, useNavigate } from "react-router-dom";

import { BrandLogo } from "../components/BrandLogo";
import { loadMedicoConfig, loadPantallaConfig } from "../constants/storage";
import { useAuth } from "../context/AuthContext";
import { defaultRouteForSession, routeAfterLogin } from "../lib/authRoutes";

const inputClass =
  "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-slate-800 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/30";

export default function LoginPage() {
  const { login, isAuthenticated, rol } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (isAuthenticated && rol) {
    return (
      <Navigate
        to={defaultRouteForSession(rol, !!loadMedicoConfig(), !!loadPantallaConfig())}
        replace
      />
    );
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await login(username.trim(), password);
      if (!session.rol) {
        setError("El servidor no devolvió el rol del usuario");
        return;
      }
      navigate(routeAfterLogin(session.rol, session.modulosPermitidos), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al iniciar sesión");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-rose-50 via-white to-rose-100 p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-lg border border-gray-100">
        <div className="mb-8 flex justify-center">
          <BrandLogo className="h-16 w-auto" />
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1">Usuario</label>
            <input
              className={inputClass}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1">Contraseña</label>
            <div className="relative">
              <input
                type={mostrarPassword ? "text" : "password"}
                className={`${inputClass} pr-10 [&::-ms-clear]:hidden [&::-ms-reveal]:hidden`}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={() => setMostrarPassword((v) => !v)}
                className="absolute inset-y-0 right-0 flex cursor-pointer items-center pr-3 text-slate-400 transition-colors hover:text-slate-600"
                aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                title={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              >
                {mostrarPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden />
                )}
              </button>
            </div>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-rose-600 py-2.5 font-medium text-white hover:bg-rose-700 disabled:opacity-60 transition-colors"
          >
            {loading ? "Ingresando..." : "Iniciar sesión"}
          </button>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="text-center text-[11px] leading-relaxed text-slate-400 sm:text-xs">
              ¿Aún no tienes usuario? Comunícate con el área de Sistemas o envía un correo a{" "}
              <a
                href="https://mail.google.com/mail/?view=cm&fs=1&to=gestor.datos@laliga.org.co&su=Solicitud%20de%20usuario%20-%20Llamador%20pacientes"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-slate-500 underline decoration-slate-300 underline-offset-2 transition-colors hover:text-[#E11D48] hover:decoration-[#E11D48]"
              >
                gestor.datos@laliga.org.co
              </a>{" "}
              para crear tu usuario.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
