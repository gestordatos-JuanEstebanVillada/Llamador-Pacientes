import type { TokenResponse } from "../types";

const API_BASE = "";

function authHeaders(token?: string | null, json = true): HeadersInit {
  const headers: HeadersInit = {};
  if (json) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export class ApiHttpError extends Error {
  readonly status: number;
  readonly payload: unknown;

  constructor(message: string, status: number, payload: unknown) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
    this.payload = payload;
  }
}

function formatErrorDetail(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object" && "message" in detail) {
    return String((detail as { message: string }).message);
  }
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (item && typeof item === "object" && "msg" in item) {
          return String((item as { msg: string }).msg);
        }
        return JSON.stringify(item);
      })
      .join("; ");
  }
  if (detail && typeof detail === "object") return JSON.stringify(detail);
  return "Error de servidor";
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail: unknown = res.statusText;
    let payload: unknown = null;
    try {
      const body = await res.json();
      payload = body;
      detail = body.detail ?? body;
    } catch {
      /* cuerpo no JSON */
    }
    throw new ApiHttpError(formatErrorDetail(detail), res.status, payload);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** Ejecuta fetch y luego parsea la respuesta (siempre await antes de handle). */
async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, init);
  return handle<T>(res);
}

export const api = {
  pantalla: {
    getVideoConfig: () =>
      apiFetch<import("../types").PantallaVideoConfig>("/api/pantalla/video-config"),
    getVideoConfigMe: (token: string) =>
      apiFetch<import("../types").PantallaVideoConfig>("/api/pantalla/video-config/me", {
        headers: authHeaders(token),
      }),
  },

  login: (username: string, password: string) =>
    apiFetch<TokenResponse>("/api/auth/login", {
      method: "POST",
      headers: authHeaders(null, true),
      body: JSON.stringify({ username, password }),
    }),

  me: (token: string) =>
    apiFetch<import("../types").Usuario>("/api/auth/me", { headers: authHeaders(token) }),

  getSedes: (token: string) =>
    apiFetch("/api/locations/sedes", { headers: authHeaders(token) }),

  getSalas: (token: string, sedeId: number) =>
    apiFetch(`/api/locations/sedes/${sedeId}/salas`, { headers: authHeaders(token) }),

  getConsultorios: (token: string, salaId: number) =>
    apiFetch(`/api/locations/salas/${salaId}/consultorios`, {
      headers: authHeaders(token),
    }),

  createCall: (token: string, consultorioId: number, pacienteNombre: string) =>
    apiFetch<import("../types").CurrentCall>("/api/calls", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ consultorio_id: consultorioId, paciente_nombre: pacienteNombre }),
    }),

  getMedicoCitasHoy: (token: string) =>
    apiFetch<import("../types").CitasHoy>("/api/medicos/citas-hoy", {
      headers: authHeaders(token),
    }),

  getMedicoCallsToday: (
    token: string,
    params?: { page?: number; limit?: number },
  ) => {
    const qs = new URLSearchParams();
    if (params?.page != null) qs.set("page", String(params.page));
    if (params?.limit != null) qs.set("limit", String(params.limit));
    const q = qs.toString();
    return apiFetch<import("../types").MedicoCallsToday>(
      `/api/medicos/mis-llamadas-hoy${q ? `?${q}` : ""}`,
      { headers: authHeaders(token) },
    );
  },

  getCurrentCallForSala: async (salaId: number, token: string) => {
    const res = await fetch(`${API_BASE}/api/salas/${salaId}/current-call`, {
      headers: authHeaders(token),
    });
    if (!res.ok) {
      throw new Error("No se pudo obtener la llamada vigente");
    }
    const data = await res.json();
    return data as import("../types").CurrentCall | null;
  },

  getPendingCallsForSala: (salaId: number, token: string) =>
    apiFetch<import("../types").CurrentCall[]>(`/api/pantallas/${salaId}/pendientes`, {
      headers: authHeaders(token),
    }),

  clearPantallaQueue: (salaId: number, token: string) =>
    apiFetch<{ message: string }>(`/api/pantallas/${salaId}/limpiar-cola`, {
      method: "POST",
      headers: authHeaders(token),
    }),

  getDashboardSummary: (
    token: string,
    params?: { fechaInicio?: string; fechaFin?: string },
  ) => {
    const qs = new URLSearchParams();
    if (params?.fechaInicio) qs.set("fecha_inicio", params.fechaInicio);
    if (params?.fechaFin) qs.set("fecha_fin", params.fechaFin);
    const q = qs.toString();
    return apiFetch<import("../types").DashboardSummary>(
      `/api/dashboard/summary${q ? `?${q}` : ""}`,
      { headers: authHeaders(token) },
    );
  },

  getDashboardFlujoPorHora: (
    token: string,
    params: { fecha?: string; sedeId?: number; salaId?: number },
  ) => {
    const qs = new URLSearchParams();
    if (params.fecha) qs.set("fecha", params.fecha);
    if (params.sedeId != null) qs.set("sede_id", String(params.sedeId));
    if (params.salaId != null) qs.set("sala_id", String(params.salaId));
    const q = qs.toString();
    return apiFetch<import("../types").FlujoPorHoraDashboard>(
      `/api/dashboard/flujo-por-hora${q ? `?${q}` : ""}`,
      { headers: authHeaders(token) },
    );
  },

  getDashboardTopMedicos: (
    token: string,
    params: { fecha?: string; sedeId?: number; salaId?: number },
  ) => {
    const qs = new URLSearchParams();
    if (params.fecha) qs.set("fecha", params.fecha);
    if (params.sedeId != null) qs.set("sede_id", String(params.sedeId));
    if (params.salaId != null) qs.set("sala_id", String(params.salaId));
    const q = qs.toString();
    return apiFetch<import("../types").TopMedicosDashboard>(
      `/api/dashboard/top-medicos${q ? `?${q}` : ""}`,
      { headers: authHeaders(token) },
    );
  },

  getProduccionDashboard: (
    token: string,
    params: { startDate: string; endDate: string },
  ) => {
    const qs = new URLSearchParams({
      start_date: params.startDate,
      end_date: params.endDate,
    });
    return apiFetch<import("../types").ProduccionDashboard>(
      `/api/dashboard/produccion?${qs.toString()}`,
      { headers: authHeaders(token) },
    );
  },

  getDoctorDashboard: (
    token: string,
    medicoId: number,
    params?: { fecha?: string; page?: number; limit?: number },
  ) => {
    const qs = new URLSearchParams();
    if (params?.fecha) qs.set("fecha", params.fecha);
    if (params?.page != null) qs.set("page", String(params.page));
    if (params?.limit != null) qs.set("limit", String(params.limit));
    const q = qs.toString();
    return apiFetch<import("../types").DoctorDashboardDetail>(
      `/api/dashboard/doctor/${medicoId}${q ? `?${q}` : ""}`,
      { headers: authHeaders(token) },
    );
  },

  admin: {
    metrics: (token: string) =>
      apiFetch("/api/admin/dashboard/metrics", { headers: authHeaders(token) }),

    listSedes: (token: string) =>
      apiFetch("/api/admin/sedes", { headers: authHeaders(token) }),

    createSede: (token: string, data: unknown) =>
      apiFetch("/api/admin/sedes", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    updateSede: (token: string, id: number, data: unknown) =>
      apiFetch(`/api/admin/sedes/${id}`, {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    deleteSede: (token: string, id: number) =>
      apiFetch(`/api/admin/sedes/${id}`, { method: "DELETE", headers: authHeaders(token) }),

    listSalas: (token: string, sedeId?: number) =>
      apiFetch(
        `/api/admin/salas${sedeId != null ? `?sede_id=${sedeId}` : ""}`,
        { headers: authHeaders(token) },
      ),

    createSala: (token: string, data: unknown) =>
      apiFetch("/api/admin/salas", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    updateSala: (token: string, id: number, data: unknown) =>
      apiFetch(`/api/admin/salas/${id}`, {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    deleteSala: (token: string, id: number) =>
      apiFetch(`/api/admin/salas/${id}`, { method: "DELETE", headers: authHeaders(token) }),

    listConsultorios: (token: string, salaId?: number) =>
      apiFetch(
        `/api/admin/consultorios${salaId != null ? `?sala_id=${salaId}` : ""}`,
        { headers: authHeaders(token) },
      ),

    createConsultorio: (token: string, data: unknown) =>
      apiFetch("/api/admin/consultorios", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    updateConsultorio: (token: string, id: number, data: unknown) =>
      apiFetch(`/api/admin/consultorios/${id}`, {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    deleteConsultorio: (token: string, id: number) =>
      apiFetch(`/api/admin/consultorios/${id}`, {
        method: "DELETE",
        headers: authHeaders(token),
      }),

    listPantallas: (token: string) =>
      apiFetch("/api/admin/pantallas", { headers: authHeaders(token) }),

    createPantalla: (token: string, data: unknown) =>
      apiFetch("/api/admin/pantallas", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    updatePantalla: (token: string, id: number, data: unknown) =>
      apiFetch(`/api/admin/pantallas/${id}`, {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    deletePantalla: (token: string, id: number) =>
      apiFetch(`/api/admin/pantallas/${id}`, { method: "DELETE", headers: authHeaders(token) }),

    getPantallaVideoAdmin: (token: string) =>
      apiFetch<import("../types").PantallaVideoAdminState>("/api/admin/pantalla-video", {
        headers: authHeaders(token),
      }),

    putPantallaVideoGlobal: (
      token: string,
      body: { url?: string; use_default?: boolean; limpiar_personalizados?: boolean },
    ) =>
      apiFetch<import("../types").PantallaVideoConfig>("/api/admin/pantalla-video/global", {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify(body),
      }),

    putPantallaVideoScreen: (
      token: string,
      usuarioId: number,
      body: { url?: string; use_default?: boolean; inherit_global?: boolean },
    ) =>
      apiFetch<import("../types").PantallaVideoConfig>(
        `/api/admin/pantalla-video/pantallas/${usuarioId}`,
        {
          method: "PUT",
          headers: authHeaders(token),
          body: JSON.stringify(body),
        },
      ),

    clearPantallaVideoScreen: (token: string, usuarioId: number) =>
      apiFetch<import("../types").PantallaVideoConfig>(
        `/api/admin/pantalla-video/pantallas/${usuarioId}`,
        { method: "DELETE", headers: authHeaders(token) },
      ),

    setPantallaVideoYoutube: (token: string, url: string) =>
      apiFetch<import("../types").PantallaVideoConfig>("/api/admin/llamador/video/youtube", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ url }),
      }),

    restorePantallaVideoDefault: (token: string) =>
      apiFetch<import("../types").PantallaVideoConfig>("/api/admin/llamador/video/default", {
        method: "POST",
        headers: authHeaders(token, false),
      }),

    listMedicos: (token: string) =>
      apiFetch("/api/admin/medicos", { headers: authHeaders(token) }),

    createMedico: (token: string, data: unknown) =>
      apiFetch("/api/admin/medicos", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    updateMedico: (token: string, id: number, data: unknown) =>
      apiFetch(`/api/admin/medicos/${id}`, {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    deleteMedico: (token: string, id: number) =>
      apiFetch(`/api/admin/medicos/${id}`, { method: "DELETE", headers: authHeaders(token) }),

    listUsuarios: (token: string) =>
      apiFetch("/api/admin/usuarios", { headers: authHeaders(token) }),

    createUsuario: (token: string, data: unknown) =>
      apiFetch("/api/admin/usuarios", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    updateUsuario: (token: string, id: number, data: unknown) =>
      apiFetch(`/api/admin/usuarios/${id}`, {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify(data),
      }),

    deleteUsuario: (token: string, id: number) =>
      apiFetch(`/api/admin/usuarios/${id}`, { method: "DELETE", headers: authHeaders(token) }),

    listUsuariosPorRol: (token: string, rol: string, contexto: "LLAMADOR" | "DIGITURNO" = "LLAMADOR") =>
      apiFetch<import("../types").UsuarioFiltroOption[]>(
        `/api/admin/usuarios-por-rol?rol=${encodeURIComponent(rol)}&contexto=${contexto}`,
        { headers: authHeaders(token) },
      ),

    listAuditoria: (
      token: string,
      params?: {
        contexto?: "LLAMADOR" | "DIGITURNO";
        rol?: string;
        usuarioId?: number;
        fechaInicio?: string;
        fechaFin?: string;
        page?: number;
        limit?: number;
      },
    ) => {
      const qs = new URLSearchParams();
      if (params?.contexto) qs.set("contexto", params.contexto);
      if (params?.rol) qs.set("rol", params.rol);
      if (params?.usuarioId != null) qs.set("usuario_id", String(params.usuarioId));
      if (params?.fechaInicio) qs.set("fecha_inicio", params.fechaInicio);
      if (params?.fechaFin) qs.set("fecha_fin", params.fechaFin);
      if (params?.page != null) qs.set("page", String(params.page));
      if (params?.limit != null) qs.set("limit", String(params.limit));
      const q = qs.toString();
      return apiFetch<import("../types").AuditoriaList>(
        `/api/admin/auditoria${q ? `?${q}` : ""}`,
        { headers: authHeaders(token) },
      );
    },

    getConsultoriosEnVivo: (token: string) =>
      apiFetch<import("../types").ConsultoriosEnVivoResponse>("/api/admin/consultorios/en-vivo", {
        headers: authHeaders(token),
      }),

    getAgendaHoyMedico: (token: string, usuario: string, consultorioId?: number) => {
      const qs = new URLSearchParams({ usuario });
      if (consultorioId != null) qs.set("consultorio_id", String(consultorioId));
      return apiFetch<import("../types").AdminAgendaHoy>(
        `/api/admin/ocupacion-vivo/agenda-hoy?${qs.toString()}`,
        { headers: authHeaders(token) },
      );
    },
  },

  postMedicoPresencia: (
    token: string,
    body: { sede_id: number; sala_id: number; consultorio_id: number },
  ) =>
    apiFetch<{ ok: boolean }>("/api/medicos/presencia", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  deleteMedicoPresencia: (token: string) =>
    apiFetch<{ ok: boolean }>("/api/medicos/presencia", {
      method: "DELETE",
      headers: authHeaders(token),
    }),

  logout: (token: string) =>
    apiFetch<{ message: string }>("/api/auth/logout", {
      method: "POST",
      headers: authHeaders(token),
    }),

  patchPantallaModo: (
    token: string,
    identificador: string,
    modo: import("../types").ModoVisualizacion,
  ) =>
    apiFetch(`/api/pantallas/${encodeURIComponent(identificador)}/modo`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ modo_visualizacion: modo, modo }),
    }),

  digiturno: {
    listPrioridades: (token: string, soloActivas = true) =>
      apiFetch<import("../types").DigiturnoPrioridad[]>(
        `/api/digiturno/prioridades?solo_activas=${soloActivas ? "true" : "false"}`,
        { headers: authHeaders(token) },
      ),

    createPrioridad: (token: string, body: unknown) =>
      apiFetch("/api/digiturno/admin/prioridades", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(body),
      }),

    updatePrioridad: (token: string, id: number, body: unknown) =>
      apiFetch<import("../types").DigiturnoPrioridad>(`/api/digiturno/admin/prioridades/${id}`, {
        method: "PATCH",
        headers: authHeaders(token),
        body: JSON.stringify(body),
      }),

    deletePrioridad: (token: string, id: number) =>
      apiFetch<{ ok: boolean; id: number }>(`/api/digiturno/admin/prioridades/${id}`, {
        method: "DELETE",
        headers: authHeaders(token),
      }),

    listLetras: (token: string, params?: { sedeId?: number; soloActivas?: boolean }) => {
      const qs = new URLSearchParams();
      if (params?.sedeId != null) qs.set("sede_id", String(params.sedeId));
      if (params?.soloActivas) qs.set("solo_activas", "true");
      const q = qs.toString();
      return apiFetch<import("../types").DigiturnoLetra[]>(
        `/api/digiturno/letras${q ? `?${q}` : ""}`,
        { headers: authHeaders(token) },
      );
    },

    createLetra: (token: string, body: unknown) =>
      apiFetch("/api/digiturno/admin/letras", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(body),
      }),

    updateLetra: (token: string, id: number, body: unknown) =>
      apiFetch<import("../types").DigiturnoLetra>(`/api/digiturno/admin/letras/${id}`, {
        method: "PATCH",
        headers: authHeaders(token),
        body: JSON.stringify(body),
      }),

    deleteLetra: (token: string, id: number) =>
      apiFetch<{ ok: boolean; id: number }>(`/api/digiturno/admin/letras/${id}`, {
        method: "DELETE",
        headers: authHeaders(token),
      }),

    listVentanillas: (
      token: string,
      params?: { salaId?: number; sedeId?: number; soloActivas?: boolean },
    ) => {
      const qs = new URLSearchParams();
      if (params?.salaId != null) qs.set("sala_id", String(params.salaId));
      if (params?.sedeId != null) qs.set("sede_id", String(params.sedeId));
      if (params?.soloActivas) qs.set("solo_activas", "true");
      qs.set("_t", String(Date.now()));
      const q = qs.toString();
      return apiFetch<import("../types").DigiturnoVentanilla[]>(
        `/api/digiturno/ventanillas?${q}`,
        { headers: authHeaders(token), cache: "no-store" },
      );
    },

    createVentanilla: (token: string, body: unknown) =>
      apiFetch("/api/digiturno/ventanillas", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(body),
      }),

    updateVentanilla: (token: string, id: number, body: unknown) =>
      apiFetch(`/api/digiturno/ventanillas/${id}`, {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify(body),
      }),

    patchVentanillaLlamadoAutomatico: (
      token: string,
      ventanillaId: number,
      body: { llamado_automatico: boolean; tiempo_espera_segundos: number },
    ) =>
      apiFetch<import("../types").DigiturnoVentanilla>(
        `/api/digiturno/admin/ventanillas/${ventanillaId}/llamado-automatico`,
        {
          method: "PATCH",
          headers: authHeaders(token),
          body: JSON.stringify(body),
        },
      ),

    getAutoResetConfig: (token: string) =>
      apiFetch<import("../types").DigiturnoAutoResetConfig>(
        `/api/digiturno/admin/ventanillas/auto-reset-config?_t=${Date.now()}`,
        { headers: authHeaders(token), cache: "no-store" },
      ),

    putAutoResetConfig: (token: string, body: { activo: boolean }) =>
      apiFetch<import("../types").DigiturnoAutoResetConfig>(
        "/api/digiturno/admin/ventanillas/auto-reset-config",
        {
          method: "PUT",
          headers: authHeaders(token),
          body: JSON.stringify(body),
          cache: "no-store",
        },
      ),

    deleteVentanilla: (token: string, id: number) =>
      apiFetch(`/api/digiturno/ventanillas/${id}`, {
        method: "DELETE",
        headers: authHeaders(token),
      }),

    consultarPaciente: (token: string, cedula: string) =>
      apiFetch<import("../types").PacienteDigiturnoConsulta>(
        `/api/digiturno/paciente/${encodeURIComponent(cedula)}`,
        { headers: authHeaders(token) },
      ),

    emitirTurno: (token: string, body: unknown) =>
      apiFetch<import("../types").DigiturnoTurno>("/api/digiturno/turnos", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(body),
      }),

    recepcionMiConfig: (token: string) =>
      apiFetch<import("../types").RecepcionMiConfig>("/api/digiturno/recepcion/mi-config", {
        headers: authHeaders(token),
        cache: "no-store",
      }),

    recepcionUsuariosAdminList: (token: string) =>
      apiFetch<import("../types").RecepcionUsuariosAdminList>(
        "/api/admin/digiturno/recepcion-usuarios",
        { headers: authHeaders(token), cache: "no-store" },
      ),

    saveRecepcionUsuarioConfig: (
      token: string,
      username: string,
      body: import("../types").RecepcionUsuarioConfigEntry,
    ) =>
      apiFetch<import("../types").RecepcionUsuarioConfigEntry>(
        `/api/admin/digiturno/recepcion-usuarios/${encodeURIComponent(username)}`,
        {
          method: "PUT",
          headers: authHeaders(token),
          body: JSON.stringify({
            todas_sedes_salas: body.todas_sedes_salas,
            sedes_permitidas: body.sedes_permitidas,
            salas_permitidas: body.salas_permitidas,
            pedir_cedula: body.pedir_cedula,
          }),
        },
      ),

    resetRecepcionUsuarioConfig: (token: string, username: string) =>
      apiFetch<import("../types").RecepcionUsuarioConfigEntry>(
        `/api/admin/digiturno/recepcion-usuarios/${encodeURIComponent(username)}`,
        { method: "DELETE", headers: authHeaders(token) },
      ),

    listTurnosHoy: (
      token: string,
      params: { sedeId: number; salaId?: number; estado?: string; busqueda?: string },
    ) => {
      const qs = new URLSearchParams();
      qs.set("sede_id", String(params.sedeId));
      if (params?.salaId != null) qs.set("sala_id", String(params.salaId));
      if (params?.estado) qs.set("estado", params.estado);
      if (params?.busqueda) qs.set("busqueda", params.busqueda);
      const q = qs.toString();
      return apiFetch<import("../types").DigiturnoTurno[]>(
        `/api/digiturno/turnos/hoy${q ? `?${q}` : ""}`,
        { headers: authHeaders(token) },
      );
    },

    reasignarLetra: (token: string, turnoId: number, body: unknown) =>
      apiFetch<import("../types").DigiturnoTurno>(
        `/api/digiturno/turnos/${turnoId}/reasignar-letra`,
        {
          method: "PATCH",
          headers: authHeaders(token),
          body: JSON.stringify(body),
        },
      ),

    ocuparVentanilla: (token: string, ventanillaId: number) =>
      apiFetch(`/api/digiturno/ventanillas/${ventanillaId}/ocupar`, {
        method: "POST",
        headers: authHeaders(token),
      }),

    liberarVentanilla: (token: string, ventanillaId: number) =>
      apiFetch(`/api/digiturno/ventanillas/${ventanillaId}/liberar`, {
        method: "POST",
        headers: authHeaders(token),
      }),

    getEstadoConexionFacturacion: (token: string, ventanillaId: number) =>
      apiFetch<import("../types").FacturacionEstadoConexion>(
        `/api/digiturno/facturacion/estado-conexion?ventanilla_id=${ventanillaId}`,
        { headers: authHeaders(token) },
      ),

    setEstadoConexionFacturacion: (
      token: string,
      body: {
        ventanillaId: number;
        sedeId: number;
        salaId: number;
        desconectado: boolean;
        motivo?: string;
      },
    ) =>
      apiFetch<import("../types").FacturacionEstadoConexion>(
        `/api/digiturno/facturacion/estado-conexion`,
        {
          method: "POST",
          headers: { ...authHeaders(token), "Content-Type": "application/json" },
          body: JSON.stringify({
            ventanilla_id: body.ventanillaId,
            sede_id: body.sedeId,
            sala_id: body.salaId,
            desconectado: body.desconectado,
            motivo: body.motivo,
          }),
        },
      ),

    desconectarFacturacion: (token: string) =>
      apiFetch(`/api/digiturno/facturacion/desconectar`, {
        method: "POST",
        headers: authHeaders(token),
      }),

    reattachFacturacion: (
      token: string,
      body: { ventanillaId: number; sedeId: number; salaId: number; tabId?: string },
    ) =>
      apiFetch(`/api/digiturno/facturacion/reattach`, {
        method: "POST",
        headers: { ...authHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify({
          ventanilla_id: body.ventanillaId,
          sede_id: body.sedeId,
          sala_id: body.salaId,
          tab_id: body.tabId,
        }),
      }),

    notifyFacturacionPagehide: (token: string, tabId: string) =>
      apiFetch(`/api/digiturno/facturacion/pagehide`, {
        method: "POST",
        headers: { ...authHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify({ tab_id: tabId }),
        keepalive: true,
      }),

    getCola: (token: string, sedeId: number, salaId: number, ventanillaId?: number) => {
      const qs = new URLSearchParams({ sede_id: String(sedeId) });
      if (ventanillaId != null) qs.set("ventanilla_id", String(ventanillaId));
      return apiFetch<import("../types").DigiturnoColaFacturacion>(
        `/api/digiturno/cola/${salaId}?${qs}`,
        { headers: authHeaders(token) },
      );
    },

    getAsignacionVentanillas: (token: string, sedeId: number, salaId: number) => {
      const q = new URLSearchParams({ sede_id: String(sedeId), sala_id: String(salaId) });
      return apiFetch<import("../types").DigiturnoAsignacionVentanillas>(
        `/api/digiturno/admin/asignacion-ventanillas?${q}`,
        { headers: authHeaders(token) },
      );
    },

    getAsignacionVentanillasResumen: (token: string, sedeId?: number) => {
      const q = sedeId != null ? `?${new URLSearchParams({ sede_id: String(sedeId) })}` : "";
      return apiFetch<import("../types").DigiturnoAsignacionResumen>(
        `/api/digiturno/admin/asignacion-ventanillas/resumen${q}`,
        { headers: authHeaders(token) },
      );
    },

    asignarLetrasVentanilla: (
      token: string,
      ventanillaId: number,
      body: { letra_id?: number; letra_ids?: number[] },
    ) =>
      apiFetch(`/api/digiturno/admin/ventanillas/${ventanillaId}/letras`, {
        method: "POST",
        headers: { ...authHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),

    quitarLetraVentanilla: (token: string, ventanillaId: number, letraId: number) =>
      apiFetch(`/api/digiturno/admin/ventanillas/${ventanillaId}/letras/${letraId}`, {
        method: "DELETE",
        headers: authHeaders(token),
      }),

    limpiarLetrasVentanilla: (token: string, ventanillaId: number) =>
      apiFetch(`/api/digiturno/admin/ventanillas/${ventanillaId}/letras`, {
        method: "DELETE",
        headers: authHeaders(token),
      }),

    listRecepciones: (
      token: string,
      params?: { sedeId?: number; salaId?: number; soloActivas?: boolean },
    ) => {
      const qs = new URLSearchParams();
      if (params?.sedeId != null) qs.set("sede_id", String(params.sedeId));
      if (params?.salaId != null) qs.set("sala_id", String(params.salaId));
      if (params?.soloActivas != null) qs.set("solo_activas", params.soloActivas ? "true" : "false");
      const q = qs.toString();
      return apiFetch<import("../types").DigiturnoRecepcionPuesto[]>(
        `/api/digiturno/admin/recepciones${q ? `?${q}` : ""}`,
        { headers: authHeaders(token) },
      );
    },

    createRecepcion: (
      token: string,
      body: { sala_id: number; nombre: string; activo?: boolean },
    ) =>
      apiFetch<import("../types").DigiturnoRecepcionPuesto>("/api/digiturno/admin/recepciones", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(body),
      }),

    updateRecepcion: (token: string, id: number, body: unknown) =>
      apiFetch<import("../types").DigiturnoRecepcionPuesto>(`/api/digiturno/admin/recepciones/${id}`, {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify(body),
      }),

    deleteRecepcion: (token: string, id: number) =>
      apiFetch(`/api/digiturno/admin/recepciones/${id}`, {
        method: "DELETE",
        headers: authHeaders(token),
      }),

    getAsignacionRecepciones: (token: string, sedeId: number, salaId: number) => {
      const q = new URLSearchParams({ sede_id: String(sedeId), sala_id: String(salaId) });
      return apiFetch<import("../types").DigiturnoAsignacionRecepciones>(
        `/api/digiturno/admin/asignacion-recepciones?${q}`,
        { headers: authHeaders(token) },
      );
    },

    asignarLetrasRecepcion: (
      token: string,
      recepcionId: number,
      body: { letra_id?: number; letra_ids?: number[] },
    ) =>
      apiFetch(`/api/digiturno/admin/recepciones/${recepcionId}/letras`, {
        method: "POST",
        headers: { ...authHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),

    quitarLetraRecepcion: (token: string, recepcionId: number, letraId: number) =>
      apiFetch(`/api/digiturno/admin/recepciones/${recepcionId}/letras/${letraId}`, {
        method: "DELETE",
        headers: authHeaders(token),
      }),

    limpiarLetrasRecepcion: (token: string, recepcionId: number) =>
      apiFetch(`/api/digiturno/admin/recepciones/${recepcionId}/letras`, {
        method: "DELETE",
        headers: authHeaders(token),
      }),

    getRecepcionLetrasDisponibles: (token: string, sedeId: number, salaId: number) => {
      const q = new URLSearchParams({
        sede_id: String(sedeId),
        sala_id: String(salaId),
      });
      return apiFetch<import("../types").DigiturnoRecepcionLetrasDisponibles>(
        `/api/digiturno/recepcion/letras-disponibles?${q}`,
        { headers: authHeaders(token) },
      );
    },

    asignarLetraSalaRecepcion: (
      token: string,
      salaId: number,
      body: { letra_id?: number; letra_ids?: number[] },
    ) =>
      apiFetch(`/api/digiturno/admin/salas/${salaId}/letras`, {
        method: "POST",
        headers: { ...authHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),

    quitarLetraSalaRecepcion: (token: string, salaId: number, letraId: number) =>
      apiFetch(`/api/digiturno/admin/salas/${salaId}/letras/${letraId}`, {
        method: "DELETE",
        headers: authHeaders(token),
      }),

    limpiarLetrasSalaRecepcion: (token: string, salaId: number) =>
      apiFetch(`/api/digiturno/admin/salas/${salaId}/letras`, {
        method: "DELETE",
        headers: authHeaders(token),
      }),

    getRecepcionPuestosOperativos: (token: string, sedeId: number, salaId: number) => {
      const q = new URLSearchParams({ sede_id: String(sedeId), sala_id: String(salaId) });
      return apiFetch<import("../types").DigiturnoRecepcionOperativa>(
        `/api/digiturno/recepcion/puestos?${q}`,
        { headers: authHeaders(token) },
      );
    },

    ocuparRecepcionPuesto: (token: string, recepcionId: number) =>
      apiFetch<import("../types").DigiturnoRecepcionPuesto>(
        `/api/digiturno/recepcion/puestos/${recepcionId}/ocupar`,
        { method: "POST", headers: authHeaders(token) },
      ),

    desconectarRecepcion: (token: string) =>
      apiFetch(`/api/digiturno/recepcion/desconectar`, {
        method: "POST",
        headers: authHeaders(token),
      }),

    liberarRecepcionPuesto: (token: string, recepcionId: number) =>
      apiFetch<import("../types").DigiturnoRecepcionPuesto>(
        `/api/digiturno/recepcion/puestos/${recepcionId}/liberar`,
        { method: "POST", headers: authHeaders(token) },
      ),

    getTurnoActivoVentanilla: (token: string, ventanillaId: number) =>
      apiFetch<import("../types").DigiturnoTurno | null>(
        `/api/digiturno/ventanillas/${ventanillaId}/turno-activo`,
        { headers: authHeaders(token) },
      ),

    liberarTurnoAtrapado: (token: string, ventanillaId: number, turnoId?: number) => {
      const q = turnoId != null ? `?turno_id=${turnoId}` : "";
      return apiFetch<{ liberados: number; fichas: string[]; mensaje: string }>(
        `/api/digiturno/ventanillas/${ventanillaId}/liberar-atrapado${q}`,
        { method: "POST", headers: authHeaders(token) },
      );
    },

    llamarSiguiente: (token: string, ventanillaId: number) =>
      apiFetch<import("../types").DigiturnoTurno>(
        `/api/digiturno/ventanillas/${ventanillaId}/llamar-siguiente`,
        { method: "POST", headers: authHeaders(token) },
      ),

    llamarTurno: (token: string, turnoId: number, ventanillaId: number) =>
      apiFetch<import("../types").DigiturnoTurno>(`/api/digiturno/turnos/${turnoId}/llamar`, {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ ventanilla_id: ventanillaId }),
      }),

    rellamarTurnoEnTv: (token: string, turnoId: number, ventanillaId: number) =>
      apiFetch<import("../types").DigiturnoTurno>(`/api/digiturno/turnos/${turnoId}/rellamar-tv`, {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ ventanilla_id: ventanillaId }),
      }),

    iniciarAtencion: (token: string, turnoId: number) =>
      apiFetch<import("../types").DigiturnoTurno>(
        `/api/digiturno/turnos/${turnoId}/iniciar-atencion`,
        { method: "POST", headers: authHeaders(token) },
      ),

    finalizarFacturacion: (token: string, turnoId: number) =>
      apiFetch<import("../types").DigiturnoTurno>(
        `/api/digiturno/turnos/${turnoId}/finalizar-facturacion`,
        { method: "POST", headers: authHeaders(token) },
      ),

    noPresentado: (token: string, turnoId: number) =>
      apiFetch<import("../types").DigiturnoTurno>(
        `/api/digiturno/turnos/${turnoId}/no-presentado`,
        { method: "POST", headers: authHeaders(token) },
      ),

    anularTurno: (token: string, turnoId: number) =>
      apiFetch<import("../types").DigiturnoTurno>(`/api/digiturno/turnos/${turnoId}/anular`, {
        method: "POST",
        headers: authHeaders(token),
      }),

    reasignarVentanilla: (token: string, turnoId: number, body: unknown) =>
      apiFetch<import("../types").DigiturnoTurno>(
        `/api/digiturno/turnos/${turnoId}/reasignar-ventanilla`,
        {
          method: "PATCH",
          headers: authHeaders(token),
          body: JSON.stringify(body),
        },
      ),

    destinosReasignacion: (token: string, sedeId: number) =>
      apiFetch<import("../types").DigiturnoDestinosReasignacion>(
        `/api/digiturno/sedes/${sedeId}/destinos-reasignacion`,
        { headers: authHeaders(token) },
      ),

    reasignarTurno: (
      token: string,
      turnoId: number,
      body: {
        sala_destino_id: number;
        ventanilla_destino_id?: number | null;
        motivo?: string;
      },
    ) =>
      apiFetch<import("../types").DigiturnoTurno>(`/api/digiturno/turnos/${turnoId}/reasignar`, {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(body),
      }),

    pantallaEstado: (token: string, codigo: string) =>
      apiFetch<import("../types").PantallaDigiturnoEstado>(
        `/api/digiturno/pantallas/${encodeURIComponent(codigo)}/estado`,
        { headers: authHeaders(token) },
      ),

    produccionFacturacion: (
      token: string,
      params: {
        fechaInicio?: string;
        fechaFin?: string;
        sedeId?: number;
        salaId?: number;
        facturadorId?: number;
      },
    ) => {
      const qs = new URLSearchParams();
      if (params.fechaInicio) qs.set("fecha_inicio", params.fechaInicio);
      if (params.fechaFin) qs.set("fecha_fin", params.fechaFin);
      if (params.sedeId != null) qs.set("sede_id", String(params.sedeId));
      if (params.salaId != null) qs.set("sala_id", String(params.salaId));
      if (params.facturadorId != null) qs.set("facturador_id", String(params.facturadorId));
      const q = qs.toString();
      return apiFetch<import("../types").ProduccionFacturacionResponse>(
        `/api/digiturno/analitica/produccion-facturacion${q ? `?${q}` : ""}`,
        { headers: authHeaders(token) },
      );
    },

    monitoreoDia: (token: string, fecha?: string) => {
      const qs = fecha ? `?fecha=${encodeURIComponent(fecha)}` : "";
      return apiFetch<import("../types").MonitoreoDiaResponse>(
        `/api/digiturno/analitica/monitoreo/dia${qs}`,
        { headers: authHeaders(token) },
      );
    },

    monitoreoUsuario: (token: string, usuarioId: number, fecha?: string) => {
      const qs = fecha ? `?fecha=${encodeURIComponent(fecha)}` : "";
      return apiFetch<import("../types").MonitoreoUsuarioDetalleResponse>(
        `/api/digiturno/analitica/monitoreo/usuario/${usuarioId}${qs}`,
        { headers: authHeaders(token) },
      );
    },

    estadisticas: (
      token: string,
      params: {
        fechaInicio: string;
        fechaFin: string;
        sedeId?: number;
        salaId?: number;
        letraId?: number;
        area?: import("../types").DigiturnoEstadisticasArea;
      },
    ) => {
      const qs = new URLSearchParams({
        fecha_inicio: params.fechaInicio,
        fecha_fin: params.fechaFin,
      });
      if (params.sedeId != null) qs.set("sede_id", String(params.sedeId));
      if (params.salaId != null) qs.set("sala_id", String(params.salaId));
      if (params.letraId != null) qs.set("letra_id", String(params.letraId));
      if (params.area && params.area !== "todos") qs.set("area", params.area);
      return apiFetch<import("../types").DigiturnoEstadisticas>(
        `/api/digiturno/estadisticas?${qs.toString()}`,
        { headers: authHeaders(token) },
      );
    },

    trazabilidadResumen: (
      token: string,
      params: { fechaInicio?: string; fechaFin?: string; sedeId?: number; refresh?: boolean },
      init?: RequestInit,
    ) => {
      const qs = new URLSearchParams();
      if (params.fechaInicio) qs.set("fecha_inicio", params.fechaInicio);
      if (params.fechaFin) qs.set("fecha_fin", params.fechaFin);
      if (params.sedeId != null) qs.set("sede_id", String(params.sedeId));
      if (params.refresh) qs.set("refresh", "true");
      const q = qs.toString();
      return apiFetch<import("../types").DigiturnoTrazabilidadResumen>(
        `/api/admin/digiturno/trazabilidad/resumen${q ? `?${q}` : ""}`,
        { headers: authHeaders(token), ...init },
      );
    },

    trazabilidadPacientes: (
      token: string,
      params: {
        fechaInicio?: string;
        fechaFin?: string;
        sedeId?: number;
        medicoId?: number;
        estado?: string;
        search?: string;
        page?: number;
        pageSize?: number;
        refresh?: boolean;
        listaCompleta?: boolean;
      },
      init?: RequestInit,
    ) => {
      const qs = new URLSearchParams();
      if (params.fechaInicio) qs.set("fecha_inicio", params.fechaInicio);
      if (params.fechaFin) qs.set("fecha_fin", params.fechaFin);
      if (params.sedeId != null) qs.set("sede_id", String(params.sedeId));
      if (params.medicoId != null) qs.set("medico_id", String(params.medicoId));
      if (params.estado) qs.set("estado", params.estado);
      if (params.search?.trim()) qs.set("search", params.search.trim());
      if (params.page != null) qs.set("page", String(params.page));
      if (params.pageSize != null) qs.set("page_size", String(params.pageSize));
      if (params.refresh) qs.set("refresh", "true");
      if (params.listaCompleta) qs.set("lista_completa", "true");
      return apiFetch<import("../types").DigiturnoTrazabilidadPacientesPage>(
        `/api/admin/digiturno/trazabilidad/pacientes?${qs.toString()}`,
        { headers: authHeaders(token), ...init },
      );
    },

    trazabilidadPacientesPorCedula: (
      token: string,
      params: {
        cedula: string;
        fechaInicio?: string;
        fechaFin?: string;
        sedeId?: number;
        medicoId?: number;
        estado?: string;
      },
      init?: RequestInit,
    ) => {
      const qs = new URLSearchParams();
      qs.set("cedula", params.cedula.trim());
      if (params.fechaInicio) qs.set("fecha_inicio", params.fechaInicio);
      if (params.fechaFin) qs.set("fecha_fin", params.fechaFin);
      if (params.sedeId != null) qs.set("sede_id", String(params.sedeId));
      if (params.medicoId != null) qs.set("medico_id", String(params.medicoId));
      if (params.estado) qs.set("estado", params.estado);
      return apiFetch<{ data: import("../types").DigiturnoTrazabilidadPaciente[] }>(
        `/api/admin/digiturno/trazabilidad/pacientes/por-cedula?${qs.toString()}`,
        { headers: authHeaders(token), ...init },
      );
    },

    produccionAutorizaciones: (
      token: string,
      params: { fechaInicio?: string; fechaFin?: string; mesAnalisis?: string; usuarioId?: number },
    ) => {
      const qs = new URLSearchParams();
      if (params.fechaInicio) qs.set("fecha_inicio", params.fechaInicio);
      if (params.fechaFin) qs.set("fecha_fin", params.fechaFin);
      if (params.mesAnalisis) qs.set("mes_analisis", params.mesAnalisis);
      if (params.usuarioId != null) qs.set("usuario_id", String(params.usuarioId));
      const q = qs.toString();
      return apiFetch<import("../types").ProduccionAutorizacionesResponse>(
        `/api/admin/digiturno/produccion-autorizaciones${q ? `?${q}` : ""}`,
        { headers: authHeaders(token) },
      );
    },

    guardarProduccionAutParametros: (
      token: string,
      body: Record<string, unknown> & { anio_mes: string; reset_overrides?: boolean },
    ) =>
      apiFetch<{ ok: boolean }>(`/api/admin/digiturno/produccion-autorizaciones/parametros`, {
        method: "PUT",
        headers: { ...authHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),

    promedioEspecialidad: (
      token: string,
      params: {
        fechaInicio?: string;
        fechaFin?: string;
        sedeId?: number;
        especialidad?: string;
      },
    ) => {
      const qs = new URLSearchParams();
      if (params.fechaInicio) qs.set("fecha_inicio", params.fechaInicio);
      if (params.fechaFin) qs.set("fecha_fin", params.fechaFin);
      if (params.sedeId != null) qs.set("sede_id", String(params.sedeId));
      if (params.especialidad?.trim()) qs.set("especialidad", params.especialidad.trim());
      const q = qs.toString();
      return apiFetch<import("../types").PromedioEspecialidadResponse>(
        `/api/admin/digiturno/promedio-especialidad${q ? `?${q}` : ""}`,
        { headers: authHeaders(token) },
      );
    },

    guardarProduccionAutLetras: (token: string, letrasActivas: string[]) =>
      apiFetch<{ catalogo_letras: import("../types").ProduccionAutCatalogoLetraRow[] }>(
        `/api/admin/digiturno/produccion-autorizaciones/letras`,
        {
          method: "PUT",
          headers: { ...authHeaders(token), "Content-Type": "application/json" },
          body: JSON.stringify({ letras_activas: letrasActivas }),
        },
      ),

    miProduccionAutorizaciones: (
      token: string,
      params: {
        fechaInicio?: string;
        fechaFin?: string;
        mesAnalisis?: string;
        periodo?: string;
      },
    ) => {
      const qs = new URLSearchParams();
      if (params.fechaInicio) qs.set("fecha_inicio", params.fechaInicio);
      if (params.fechaFin) qs.set("fecha_fin", params.fechaFin);
      if (params.mesAnalisis) qs.set("mes_analisis", params.mesAnalisis);
      if (params.periodo) qs.set("periodo", params.periodo);
      const q = qs.toString();
      return apiFetch<import("../types").MiProduccionAutorizacionesResponse>(
        `/api/digiturno/facturacion/mi-produccion-autorizaciones${q ? `?${q}` : ""}`,
        { headers: authHeaders(token) },
      );
    },

  },
};
