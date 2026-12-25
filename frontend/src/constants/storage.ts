export const AUTH_STORAGE_KEY = "llamador_auth";
export const MEDICO_CONFIG_KEY = "llamador_medico_location";
export const PANTALLA_CONFIG_KEY = "llamador_pantalla_location";
export const ADMIN_PANEL_MODULE_KEY = "llamador_admin_panel_module";
/** Clave legada (ubicación única); se migra al guardar por usuario. */
export const RECEPCION_CONFIG_KEY = "llamador_recepcion_location";

export function recepcionPuestoStorageKey(userKey: string): string {
  return `digiturno_recepcion_puesto_${userKey}`;
}
export const FACTURACION_CONFIG_KEY = "llamador_facturacion_location";

/** Sesión y config por pestaña (no compartido entre tabs del mismo navegador). */
const store = sessionStorage;

export interface MedicoStoredConfig {
  sedeId: number;
  salaId: number;
  consultorioId: number;
  sedeNombre: string;
  salaNombre: string;
  consultorioNumero: string;
  ready: boolean;
}

export type PantallaModoVisualizacion = "LLAMADOR" | "DIGITURNO" | "AMBOS";

export interface PantallaStoredConfig {
  sedeId: number;
  salaId: number;
  sedeNombre: string;
  salaNombre: string;
  modoVisualizacion?: PantallaModoVisualizacion;
  ready: boolean;
}

export function saveMedicoConfig(config: MedicoStoredConfig): void {
  store.setItem(MEDICO_CONFIG_KEY, JSON.stringify(config));
}

export function savePantallaConfig(config: PantallaStoredConfig): void {
  store.setItem(PANTALLA_CONFIG_KEY, JSON.stringify(config));
}

export function clearMedicoConfig(): void {
  store.removeItem(MEDICO_CONFIG_KEY);
}

export function clearPantallaConfig(): void {
  store.removeItem(PANTALLA_CONFIG_KEY);
}

export function loadMedicoConfig(): MedicoStoredConfig | null {
  try {
    const raw = store.getItem(MEDICO_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MedicoStoredConfig;
    return parsed.ready && parsed.consultorioId ? parsed : null;
  } catch {
    return null;
  }
}

export function pantallaModoStorageKey(salaId: number): string {
  return `llamador_pantalla_modo_sala_${salaId}`;
}

export function savePantallaModoLocal(salaId: number, modo: string): void {
  localStorage.setItem(pantallaModoStorageKey(salaId), modo);
}

export function loadPantallaModoLocal(salaId: number): string | null {
  return localStorage.getItem(pantallaModoStorageKey(salaId));
}

export function loadPantallaConfig(): PantallaStoredConfig | null {
  try {
    const raw = store.getItem(PANTALLA_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PantallaStoredConfig;
    return parsed.ready && parsed.salaId ? parsed : null;
  } catch {
    return null;
  }
}

export function loadAuthRaw(): string | null {
  return store.getItem(AUTH_STORAGE_KEY);
}

export interface StoredAuthSession {
  token: string;
  username: string;
  rol: string;
  medicoId: number | null;
  medicoNombre?: string | null;
}

/** Sesión persistida (sessionStorage); útil si React aún no propagó el contexto tras login. */
export function loadStoredAuthSession(): StoredAuthSession | null {
  try {
    const raw = loadAuthRaw();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAuthSession;
    if (!parsed.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveAuthRaw(json: string): void {
  store.setItem(AUTH_STORAGE_KEY, json);
}

export function clearAuth(): void {
  store.removeItem(AUTH_STORAGE_KEY);
}

export type AdminPanelModule = "llamador" | "digiturno";

export function loadAdminPanelModule(): AdminPanelModule {
  const v = localStorage.getItem(ADMIN_PANEL_MODULE_KEY);
  return v === "digiturno" ? "digiturno" : "llamador";
}

export function saveAdminPanelModule(module: AdminPanelModule): void {
  localStorage.setItem(ADMIN_PANEL_MODULE_KEY, module);
}

export interface OperacionStoredConfig {
  sedeId: number;
  salaId: number;
  sedeNombre: string;
  salaNombre: string;
}

export interface FacturacionStoredConfig extends OperacionStoredConfig {
  ventanillaId: number;
  ventanillaNumero: string;
  configured: boolean;
  /** Usuario que ocupó la ventanilla (validación al recargar). */
  username: string;
}

export interface RecepcionStoredConfig {
  sedeId: number;
  sedeNombre: string;
  configured: boolean;
  username: string;
  /** Legado: antes se guardaba sala/puesto fijos en recepción. */
  salaId?: number;
  salaNombre?: string;
  recepcionPuestoId?: number;
  recepcionPuestoNombre?: string;
}

const RECEPCION_ACTIVE_KEY = "llamador_recepcion_active";

export function saveRecepcionConfig(config: RecepcionStoredConfig, userKey: string): void {
  const payload: RecepcionStoredConfig = { ...config, username: userKey };
  sessionStorage.setItem(RECEPCION_ACTIVE_KEY, JSON.stringify(payload));
  localStorage.removeItem(recepcionPuestoStorageKey(userKey));
  localStorage.removeItem(RECEPCION_CONFIG_KEY);
}

export function loadRecepcionConfig(userKey: string): RecepcionStoredConfig | null {
  try {
    const raw = sessionStorage.getItem(RECEPCION_ACTIVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RecepcionStoredConfig;
      if (!parsed.configured || parsed.username !== userKey) return null;
      if (!parsed.sedeId) return null;
      return parsed;
    }
    if (userKey) {
      localStorage.removeItem(recepcionPuestoStorageKey(userKey));
    }
    localStorage.removeItem(RECEPCION_CONFIG_KEY);
    return null;
  } catch {
    return null;
  }
}

export function clearRecepcionConfig(userKey: string): void {
  sessionStorage.removeItem(RECEPCION_ACTIVE_KEY);
  if (userKey) {
    localStorage.removeItem(recepcionPuestoStorageKey(userKey));
  }
  localStorage.removeItem(RECEPCION_CONFIG_KEY);
}

export function clearRecepcionSessionStorage(userKey?: string | null): void {
  if (userKey) {
    clearRecepcionConfig(userKey);
  } else {
    sessionStorage.removeItem(RECEPCION_ACTIVE_KEY);
    localStorage.removeItem(RECEPCION_CONFIG_KEY);
  }
}

export function saveFacturacionConfig(config: FacturacionStoredConfig): void {
  sessionStorage.setItem(FACTURACION_CONFIG_KEY, JSON.stringify(config));
}

export function loadFacturacionConfig(): FacturacionStoredConfig | null {
  try {
    const raw = sessionStorage.getItem(FACTURACION_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FacturacionStoredConfig;
    if (!parsed.configured || !parsed.ventanillaId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearFacturacionConfig(): void {
  sessionStorage.removeItem(FACTURACION_CONFIG_KEY);
}

export const FACTURACION_TURNO_SESSION_PREFIX = "llamador_facturacion_turno_";

export function clearFacturacionDraft(): void {
  sessionStorage.removeItem(`${FACTURACION_CONFIG_KEY}_draft`);
}

/** Claves legadas en localStorage (ya no se escriben; se borran al login/logout). */
export function purgeLegacyFacturacionLocalStorage(): void {
  localStorage.removeItem(FACTURACION_CONFIG_KEY);
  localStorage.removeItem(`${FACTURACION_CONFIG_KEY}_draft`);
}

export function clearFacturacionSessionStorage(username?: string | null): void {
  clearFacturacionConfig();
  clearFacturacionDraft();
  purgeLegacyFacturacionLocalStorage();
  if (username) {
    sessionStorage.removeItem(`${FACTURACION_TURNO_SESSION_PREFIX}${username}`);
  }
}

/** Borrador de sede/sala para reconfigurar ventanilla sin perder ubicación. */
export function saveFacturacionDraft(config: Partial<FacturacionStoredConfig>): void {
  sessionStorage.setItem(`${FACTURACION_CONFIG_KEY}_draft`, JSON.stringify(config));
}

export const FACTURACION_TAB_ID_KEY = "llamador_facturacion_tab_id";

export function getOrCreateFacturacionTabId(): string {
  try {
    const existing = sessionStorage.getItem(FACTURACION_TAB_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    sessionStorage.setItem(FACTURACION_TAB_ID_KEY, id);
    return id;
  } catch {
    return `tab-${Date.now()}`;
  }
}

export function loadFacturacionDraft(): Partial<FacturacionStoredConfig> | null {
  try {
    const raw = sessionStorage.getItem(`${FACTURACION_CONFIG_KEY}_draft`);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<FacturacionStoredConfig>;
  } catch {
    return null;
  }
}
