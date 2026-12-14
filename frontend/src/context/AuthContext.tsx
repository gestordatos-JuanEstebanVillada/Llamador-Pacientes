import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import {
  clearAuth,
  clearFacturacionSessionStorage,
  clearMedicoConfig,
  clearPantallaConfig,
  clearRecepcionSessionStorage,
  loadAuthRaw,
  saveAuthRaw,
} from "../constants/storage";
import { api } from "../lib/api";
import type { Rol } from "../types";

interface AuthState {
  token: string | null;
  username: string | null;
  rol: Rol | null;
  medicoId: number | null;
  medicoNombre: string | null;
}

interface AuthContextValue extends AuthState {
  login: (username: string, password: string) => Promise<AuthState>;
  logout: () => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function loadStored(): AuthState {
  try {
    const raw = loadAuthRaw();
    if (!raw) {
      return { token: null, username: null, rol: null, medicoId: null, medicoNombre: null };
    }
    const parsed = JSON.parse(raw) as Partial<AuthState>;
    return {
      token: parsed.token ?? null,
      username: parsed.username ?? null,
      rol: parsed.rol ?? null,
      medicoId: parsed.medicoId ?? null,
      medicoNombre: parsed.medicoNombre ?? null,
    };
  } catch {
    return { token: null, username: null, rol: null, medicoId: null, medicoNombre: null };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(loadStored);

  const login = useCallback(async (username: string, password: string) => {
    const previous = loadStored();
    const res = await api.login(username, password);
    if (!res.access_token) {
      throw new Error("El servidor no devolvió access_token");
    }
    if (previous.username) {
      clearRecepcionSessionStorage(previous.username);
    }
    clearRecepcionSessionStorage(res.username);
    clearFacturacionSessionStorage(res.username);
    const next: AuthState = {
      token: res.access_token,
      username: res.username,
      rol: res.rol as Rol,
      medicoId: res.medico_id ?? null,
      medicoNombre: res.medico_nombre?.trim() || null,
    };
    saveAuthRaw(JSON.stringify(next));
    flushSync(() => setState(next));
    return next;
  }, []);

  const logout = useCallback(() => {
    const rolActual = state.rol;
    const tokenActual = state.token;
    if (tokenActual) {
      void api.logout(tokenActual).catch(() => {
        /* auditoría best-effort */
      });
    }
    clearAuth();
    if (state.username) {
      clearRecepcionSessionStorage(state.username);
    }
    clearFacturacionSessionStorage(state.username);
    if (rolActual === "MEDICO") {
      clearMedicoConfig();
    }
    if (rolActual === "PANTALLA") {
      clearPantallaConfig();
    }
    setState({
      token: null,
      username: null,
      rol: null,
      medicoId: null,
      medicoNombre: null,
    });
  }, [state.rol, state.token, state.username]);

  const value = useMemo(
    () => ({
      ...state,
      login,
      logout,
      isAuthenticated: Boolean(state.token),
    }),
    [state, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}
