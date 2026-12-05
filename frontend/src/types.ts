export type Rol = "ADMIN" | "GESTOR" | "MEDICO" | "PANTALLA";

export interface AuditoriaRow {
  id: number;
  usuario_id: number | null;
  nombre_usuario: string;
  rol_usuario: string;
  modulo: string;
  accion: string;
  detalles: string | null;
  fecha: string;
}

export interface AuditoriaList {
  data: AuditoriaRow[];
  total_records: number;
  current_page: number;
  total_pages: number;
}

export interface UsuarioFiltroOption {
  id: number;
  nombre: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  rol: Rol;
  username: string;
  medico_id: number | null;
}

export interface CurrentCall {
  call_id: number;
  paciente_nombre: string;
  consultorio_numero: string;
  sala_nombre: string;
  sede_nombre: string;
  fecha_llamada: string;
  fecha_expiracion: string;
  ttl_seconds: number;
}

export interface Sede {
  id: number;
  nombre: string;
  activo: boolean;
}

export interface Sala {
  id: number;
  sede_id: number;
  nombre: string;
  activo: boolean;
}

export interface Consultorio {
  id: number;
  sala_id: number;
  numero: string;
  descripcion?: string | null;
  activo: boolean;
  sala_nombre?: string;
  sede_id?: number | null;
  sede_nombre?: string;
}

export interface Pantalla {
  id: number;
  nombre: string;
  codigo: string;
  activo: boolean;
}

export interface Medico {
  id: number;
  nombre: string;
  activo: boolean;
}

export interface Usuario {
  id: number;
  username: string;
  rol: Rol;
  medico_id: number | null;
  activo: boolean;
  medico_nombre?: string | null;
  idemed?: string | null;
}

export interface DashboardMetrics {
  llamadas_hoy: number;
  llamadas_semana: number;
  pantallas_activas: number;
  sedes_activas: number;
  llamadas_por_sede: { sede: string; total: number }[];
}

export interface HourlyCallPoint {
  hour: number;
  label: string;
  total: number;
}

export interface TopDoctorPoint {
  medico_id: number;
  medico_nombre: string;
  total: number;
}

export interface DashboardSummary {
  fecha_referencia: string;
  llamadas_hoy: number;
  llamadas_semana: number;
  pantallas_activas: number;
  medicos_activos_hoy: number;
}

export interface FlujoPorHoraDashboard {
  fecha: string;
  llamadas_por_hora: HourlyCallPoint[];
}

export interface TopMedicosDashboard {
  fecha: string;
  top_medicos: TopDoctorPoint[];
}

export interface DoctorCallRow {
  fecha_llamada: string;
  paciente_nombre: string;
  consultorio_numero: string;
  sala_nombre: string;
  estado: string;
}

export interface MedicoCallTodayRow {
  fecha_llamada: string;
  paciente_nombre: string;
  consultorio_numero: string;
  estado: string;
}

export interface CitaHoyRow {
  hora: string;
  pactid: string | null;
  citcar: string | null;
  nombre: string;
  pacsex: string | null;
  citest: string;
}

export interface CitasHoy {
  fecha: string;
  username: string;
  data: CitaHoyRow[];
}

export interface MedicoCallsToday {
  fecha: string;
  data: MedicoCallTodayRow[];
  total_records: number;
  current_page: number;
  total_pages: number;
}

export interface DoctorDashboardDetail {
  medico_id: number;
  medico_nombre: string;
  fecha: string;
  total_records: number;
  current_page: number;
  total_pages: number;
  data: DoctorCallRow[];
}

export interface MedicoProduccionRow {
  medico_id: number;
  medico_nombre: string;
  activo: boolean;
  total_llamadas: number;
  promedio_diario: number;
}

export interface ProduccionDashboard {
  start_date: string;
  end_date: string;
  dias_en_rango: number;
  medicos: MedicoProduccionRow[];
}

export interface PatientCallEvent {
  type: "patient_call";
  call_id: number;
  paciente_nombre: string;
  consultorio_numero: string;
  sala_nombre: string;
  sede_nombre: string;
  fecha_llamada: string;
  fecha_expiracion: string;
  play_audio?: boolean;
}

export type ScreenWsMessage =
  | PatientCallEvent
  | { type: "idle" }
  | { type: "ping" }
  | { type: "pong" };

export interface ScreenStatusEvent {
  type: "screen_status";
  sala_id: number;
  online: boolean;
  active_screens: number;
}

export type MedicoWsMessage = ScreenStatusEvent | { type: "ping" } | { type: "pong" };

export interface ConsultorioEnVivoRow {
  consultorio_id: number;
  numero: string;
  descripcion: string | null;
  ocupado: boolean;
  usuario_id: number | null;
  username: string | null;
  medico_nombre: string | null;
  connected_at: string | null;
  minutos_conectado: number | null;
  llamados_hoy: number;
  ultimo_llamado_hora: string | null;
}

export interface SalaEnVivoGroup {
  sala_id: number;
  sala_nombre: string;
  consultorios: ConsultorioEnVivoRow[];
}

export interface SedeEnVivoGroup {
  sede_id: number;
  sede_nombre: string;
  salas: SalaEnVivoGroup[];
}

export interface ConsultoriosEnVivoTotales {
  total_consultorios: number;
  ocupados: number;
  libres: number;
  medicos_conectados: number;
}

export interface ConsultoriosEnVivoResponse {
  actualizado_en: string;
  totales: ConsultoriosEnVivoTotales;
  sedes: SedeEnVivoGroup[];
}

export type AdminOcupacionWsMessage = { type: "CONSULTORIOS_PRESENCIA_ACTUALIZADA" } | { type: "ping" } | { type: "pong" };
