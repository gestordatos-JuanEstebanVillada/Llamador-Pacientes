export type Rol =
  | "ADMIN"
  | "GESTOR"
  | "MEDICO"
  | "PANTALLA"
  | "RECEPCION"
  | "FACTURACION"
  | "AUTORIZACIONES";

export type ModoVisualizacion = "LLAMADOR" | "DIGITURNO" | "AMBOS";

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
  medico_nombre?: string | null;
  modulos_permitidos?: string[];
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

export interface RecepcionSedeCatalogo {
  id: number;
  nombre: string;
  activo: boolean;
  salas: { id: number; nombre: string; sede_id: number; activo: boolean }[];
}

export interface RecepcionUsuarioConfigEntry {
  todas_sedes_salas: boolean;
  sedes_permitidas: number[];
  salas_permitidas: number[];
  pedir_cedula: boolean;
  actualizado_por?: string | null;
  actualizado_en?: string | null;
}

export interface RecepcionUsuarioAdminRow {
  id: number;
  username: string;
  nombre: string | null;
  config: RecepcionUsuarioConfigEntry;
  es_personalizado: boolean;
  sin_accesos_activos: boolean;
  resumen_acceso: string;
}

export interface RecepcionUsuariosAdminList {
  usuarios: RecepcionUsuarioAdminRow[];
  catalogo_sedes: RecepcionSedeCatalogo[];
  total_recepcion: number;
  total_pedir_cedula: number;
  total_restriccion_personalizada: number;
}

export interface RecepcionMiConfig {
  todas_sedes_salas: boolean;
  sedes_permitidas: number[];
  salas_permitidas: number[];
  pedir_cedula: boolean;
  sin_accesos_activos: boolean;
  sedes: RecepcionSedeCatalogo[];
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
  modo_visualizacion?: ModoVisualizacion;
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
  modulos_permitidos?: string[];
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
  fecha_inicio: string;
  fecha_fin: string;
  fecha_hoy: string;
  fecha_hoy_formateada: string;
  llamadas_rango: number;
  dias_rango: number;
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
  llamados_medicos?: LlamadoMedicoHistorial[];
}

export interface DigiturnoLlamadoEvent {
  type: "digiturno_llamado";
  turno_id: number;
  codigo_ficha: string;
  ventanilla_numero: string;
  paciente_nombre: string | null;
  prioridad_nombre: string;
  fecha_expiracion_tv: string;
  rol_llamado?: string | null;
  event_id?: string;
  timestamp?: number;
}

export interface DigiturnoColaEvent {
  type: "digiturno_cola_actualizada";
  sala_id: number;
}

export interface PantallaModoEvent {
  type: "pantalla_modo_actualizado";
  codigo: string;
  sala_id?: number;
  modo_visualizacion: ModoVisualizacion;
}

export type PantallaVideoTipo = "default" | "youtube";

export interface PantallaVideoConfig {
  tipo: PantallaVideoTipo;
  url: string;
  youtube_id: string;
  nombre_archivo: string;
  actualizado_en: string;
}

export interface VideoConfigUpdatedEvent {
  type: "VIDEO_CONFIG_UPDATED";
  data: PantallaVideoConfig;
  scope?: "global" | "user";
  target_usuario_id?: number | null;
}

export interface PantallaVideoDefaultAdmin {
  tipo: PantallaVideoTipo;
  url: string;
  youtube_id: string;
  nombre_archivo: string;
  actualizado_en: string;
  updated_at: string;
  updated_by: string;
}

export interface PantallaVideoScreenRow {
  usuario_id: number;
  username: string;
  rol: string;
  en_linea: boolean;
  sede_id: number | null;
  sede_nombre: string | null;
  sala_id: number | null;
  sala_nombre: string | null;
  modo_pantalla: string | null;
  ultima_conexion: string | null;
  es_personalizado: boolean;
  video_efectivo: PantallaVideoConfig;
  updated_at: string;
}

export interface PantallaVideoAdminState {
  default_video: PantallaVideoDefaultAdmin;
  pantallas: PantallaVideoScreenRow[];
  resumen: {
    total_pantallas: number;
    en_linea: number;
    con_video_personalizado: number;
    usando_global: number;
  };
}

export type ScreenWsMessage =
  | PatientCallEvent
  | DigiturnoLlamadoEvent
  | DigiturnoColaEvent
  | PantallaModoEvent
  | VideoConfigUpdatedEvent
  | { type: "idle"; llamados_medicos?: LlamadoMedicoHistorial[] }
  | { type: "ping" }
  | { type: "pong" };

export interface DigiturnoPrioridad {
  id: number;
  nombre: string;
  nivel_prioridad: number;
  activo: boolean;
}

export interface DigiturnoLetra {
  id: number;
  sede_id?: number | null;
  letra: string;
  nombre_eps: string;
  activo: boolean;
  sede_nombre?: string;
}

export interface DigiturnoRecepcionLetrasDisponibles {
  sede_id: number;
  sala_id: number;
  letras: DigiturnoLetraMini[];
  sin_asignacion: boolean;
}

export interface DigiturnoLetraMini {
  id: number;
  letra: string;
  nombre_eps: string;
}

export interface DigiturnoVentanillaAsignacion {
  id: number;
  numero: string;
  descripcion?: string | null;
  letras_asignadas: DigiturnoLetraMini[];
}

export interface DigiturnoAsignacionVentanillas {
  letras_catalogo: DigiturnoLetraMini[];
  ventanillas: DigiturnoVentanillaAsignacion[];
}

export interface DigiturnoRecepcionAsignacion {
  id: number;
  numero: string;
  nombre?: string;
  descripcion?: string | null;
  letras_asignadas: DigiturnoLetraMini[];
}

export interface DigiturnoAsignacionRecepciones {
  letras_catalogo: DigiturnoLetraMini[];
  recepciones: DigiturnoRecepcionAsignacion[];
}

export interface DigiturnoRecepcionPuesto {
  id: number;
  sala_id: number;
  nombre: string;
  activo: boolean;
  descripcion?: string | null;
  letras_asignadas?: DigiturnoLetraMini[];
  usuario_actual_username?: string | null;
  ocupada?: boolean;
}

export interface DigiturnoRecepcionOperativa {
  sede_id: number;
  sala_id: number;
  puestos: DigiturnoRecepcionPuesto[];
}

export interface DigiturnoVentanillaResumenAsignacion {
  id: number;
  numero: string;
  descripcion?: string | null;
  letras: DigiturnoLetraMini[];
}

export interface DigiturnoSalaAsignacionResumen {
  sala_id: number;
  sala_nombre: string;
  total_ventanillas: number;
  ventanillas: DigiturnoVentanillaResumenAsignacion[];
}

export interface DigiturnoSedeAsignacionResumen {
  sede_id: number;
  sede_nombre: string;
  total_ventanillas: number;
  salas: DigiturnoSalaAsignacionResumen[];
}

export interface DigiturnoAsignacionResumenTotales {
  total_sedes: number;
  total_salas: number;
  total_ventanillas: number;
  ventanillas_configuradas: number;
  ventanillas_pendientes: number;
  total_letras_activas: number;
}

export interface DigiturnoAsignacionResumen {
  totales: DigiturnoAsignacionResumenTotales;
  sedes: DigiturnoSedeAsignacionResumen[];
}

export interface DigiturnoRecepcionResumenAsignacion {
  id: number;
  nombre: string;
  letras: DigiturnoLetraMini[];
}

export interface DigiturnoSalaRecepcionResumen {
  sala_id: number;
  sala_nombre: string;
  letras: DigiturnoLetraMini[];
  tiene_letras: boolean;
}

export interface DigiturnoSedeRecepcionResumen {
  sede_id: number;
  sede_nombre: string;
  salas: DigiturnoSalaRecepcionResumen[];
}

export interface DigiturnoAsignacionRecepcionesResumenTotales {
  total_sedes: number;
  total_salas: number;
  salas_con_letras: number;
  salas_sin_letras: number;
  total_letras_activas: number;
}

export interface DigiturnoAsignacionRecepcionesResumen {
  totales: DigiturnoAsignacionRecepcionesResumenTotales;
  sedes: DigiturnoSedeRecepcionResumen[];
}

export interface DigiturnoColaFacturacion {
  turnos: DigiturnoTurno[];
  letras_asignadas: DigiturnoLetraMini[];
  sin_letras_asignadas: boolean;
}

export interface DigiturnoVentanilla {
  id: number;
  sala_id: number;
  numero: string;
  descripcion?: string | null;
  activo: boolean;
  usuario_actual_username?: string | null;
  ocupada?: boolean;
  operador_sin_conexion?: boolean;
  usuario_id?: number | null;
  usuario_nombre?: string | null;
  username?: string | null;
  en_pausa?: boolean;
  hora_conexion?: string | null;
  llamado_automatico?: boolean;
  tiempo_espera_segundos?: number;
}

export interface DigiturnoAutoResetConfig {
  activo: boolean;
  ultimo_reset_fecha: string | null;
  ultimo_reset_ts: string | null;
  ultimo_reset_cantidad: number;
  proximo_reset_ts: string | null;
  server_now: string;
}

export interface DigiturnoVentanillaDestino {
  id: number;
  numero: string;
  descripcion?: string | null;
}

export interface DigiturnoSalaDestino {
  sala_id: number;
  sala_nombre: string;
  ventanillas: DigiturnoVentanillaDestino[];
}

export interface DigiturnoDestinosReasignacion {
  sede_id: number;
  sede_nombre: string;
  salas: DigiturnoSalaDestino[];
}

export interface DigiturnoTurno {
  id: number;
  sede_id: number;
  sala_id: number;
  letra_id: number;
  prioridad_id: number;
  fecha_operacion: string;
  numero_ficha: number;
  codigo_ficha: string;
  paciente_cedula: string;
  paciente_nombre: string | null;
  ventanilla_id: number | null;
  estado: string;
  fecha_recepcion: string;
  fecha_llamado_fact?: string | null;
  fecha_inicio_fact?: string | null;
  fecha_fin_fact?: string | null;
  prioridad_nombre?: string;
  prioridad_etiqueta?: string | null;
  tiene_tiempo_limite?: boolean;
  es_prioritaria?: boolean;
  letra?: string;
  nombre_eps?: string;
  ventanilla_numero?: string | null;
  ventanilla_nombre?: string | null;
  minutos_espera?: number | null;
  observaciones?: string | null;
  sala_nombre?: string;
  es_reasignado?: boolean;
  sala_origen_nombre?: string | null;
  ventanilla_origen_nombre?: string | null;
  ventanilla_destino_id?: number | null;
  ventanilla_destino_nombre?: string | null;
  /** Segundos en atención (reloj servidor Bogotá); solo en EN_ATENCION_FACTURACION. */
  segundos_en_atencion?: number | null;
}

export interface CitaCncitConsulta {
  hora: string;
  estado?: string | null;
  medico?: string | null;
  especialidad?: string | null;
  medico_nombre?: string | null;
  especialidad_nombre?: string | null;
  citres?: string | null;
  fecha?: string;
  servicio?: string | null;
  sede_codigo?: string | null;
  sede_nombre?: string | null;
}

export interface PacienteDigiturnoConsulta {
  encontrado: boolean;
  cedula: string;
  tipo_documento?: string | null;
  paciente_nombre?: string | null;
  nombre_completo: string | null;
  sexo?: string | null;
  fecha_nacimiento?: string | null;
  edad?: number | null;
  eps?: string | null;
  citas: CitaCncitConsulta[];
  tiene_cita_hoy?: boolean;
  detalle_cita?: { hora?: string; estado?: string; nombre?: string } | null;
}

export interface LlamadoMedicoHistorial {
  call_id: number;
  paciente_nombre: string;
  consultorio_numero: string;
  sala_nombre: string;
  sede_nombre: string;
  fecha_llamada: string;
  fecha_expiracion: string;
}

export interface PantallaDigiturnoEstado {
  modo_visualizacion: ModoVisualizacion;
  llamado_activo: {
    turno_id: number;
    codigo_ficha: string;
    ventanilla_numero: string;
    paciente_nombre: string | null;
    prioridad_nombre: string;
    fecha_expiracion_tv: string;
    rol_llamado?: string | null;
  } | null;
  ultimos_llamados: {
    codigo_ficha: string;
    ventanilla_numero: string | null;
    paciente_nombre: string | null;
    prioridad_nombre: string;
    fecha_llamado_fact: string | null;
  }[];
  en_espera_count: number;
  llamados_medicos?: LlamadoMedicoHistorial[];
}

export interface DigiturnoTrazabilidadKpis {
  total_fichas_emitidas: number;
  total_llamados_medico: number;
  promedio_recepcion_facturacion_seg: number | null;
  promedio_facturacion_medico_seg: number | null;
  promedio_total_seg: number | null;
}

export interface DigiturnoTrazabilidadPorDia {
  fecha: string;
  pacientes: number;
  promedio_recepcion_facturacion_seg: number | null;
  promedio_facturacion_medico_seg: number | null;
  promedio_total_seg: number | null;
}

export interface DigiturnoTrazabilidadPorMedico {
  medico_id: number | null;
  medico_nombre: string;
  usuario_username: string | null;
  idemed: string | null;
  sede_nombre: string | null;
  pacientes_llamados: number;
  promedio_espera_fact_medico_seg: number | null;
  min_espera_fact_medico_seg: number | null;
  max_espera_fact_medico_seg: number | null;
}

export interface DigiturnoTrazabilidadResumen {
  fecha_inicio: string;
  fecha_fin: string;
  kpis: DigiturnoTrazabilidadKpis;
  por_dia: DigiturnoTrazabilidadPorDia[];
  por_medico: DigiturnoTrazabilidadPorMedico[];
}

export interface DigiturnoTrazabilidadPaciente {
  turno_id: number;
  ficha: string;
  paciente_nombre: string | null;
  cedula: string;
  sede_nombre: string;
  sala_nombre?: string;
  letra?: string;
  eps_nombre?: string;
  prioridad_nombre?: string;
  ventanilla_nombre?: string | null;
  recepcionista_usuario?: string | null;
  recepcionista_nombre?: string | null;
  facturador_usuario?: string | null;
  facturador_nombre?: string | null;
  facturador_rol?: string | null;
  rol_atencion?: string | null;
  flujo_rol?: string | null;
  consultorio_nombre?: string | null;
  hora_recepcion: string | null;
  hora_facturacion: string | null;
  hora_inicio_facturacion?: string | null;
  hora_fin_facturacion?: string | null;
  hora_fin_atencion?: string | null;
  demora_recepcion_facturacion_seg: number | null;
  tiempo_atencion_facturacion_seg?: number | null;
  medico_id: number | null;
  medico_nombre: string | null;
  hora_llamado_medico: string | null;
  demora_facturacion_medico_seg: number | null;
  tiempo_total_seg: number | null;
  tiempo_total_ciclo_seg?: number | null;
  estado_trazabilidad: string;
  origen_atencion?: string | null;
  citest?: string | null;
  cithor_texto?: string | null;
  citdur_texto?: string | null;
  aviso_blindaje?: string | null;
  llamado_previo?: boolean | null;
}

export interface DigiturnoTrazabilidadPacientesPage {
  page: number;
  page_size: number;
  total_records: number;
  total_pages: number;
  data: DigiturnoTrazabilidadPaciente[];
  /** Alias de `data` (API). */
  items?: DigiturnoTrazabilidadPaciente[];
  /** Alias de `total_records` (API). */
  total?: number;
}

export interface FacturacionEstadoConexion {
  desconectado: boolean;
  motivo: string | null;
  hora_inicio: string | null;
  ventanilla_id: number | null;
  sede_id: number | null;
  sala_id: number | null;
  llamado_automatico?: boolean;
  tiempo_espera_segundos?: number;
}

export interface ProduccionFacturacionDesconexionDetalle {
  id: number;
  motivo: string | null;
  ventanilla: string;
  sede: string;
  fecha_iso?: string | null;
  fecha?: string | null;
  hora_inicio: string | null;
  hora_fin: string | null;
  duracion_seg: number | null;
  duracion_texto: string | null;
  en_curso: boolean;
}

export interface ProduccionFacturacionHoraRow {
  hora: string;
  etiqueta?: string | null;
  llamados: number;
  facturados: number;
}

export interface ProduccionFacturacionUbicacionRow {
  fecha_iso?: string | null;
  fecha?: string | null;
  hora_inicio_estancia?: string | null;
  hora_fin_estancia?: string | null;
  sede_id?: number | null;
  sede_nombre: string;
  sala_id?: number | null;
  sala_nombre: string;
  ventanilla_id?: number | null;
  ventanilla_numero?: string | null;
  ventanilla?: string | null;
  llamados: number;
  facturados: number;
  no_presentados: number;
  tiempo_productivo_seg: number;
}

export interface ProduccionFacturacionTurnoDetalle {
  turno_id: number;
  ficha: string;
  paciente_nombre: string | null;
  cedula: string;
  sede: string;
  sala: string;
  ventanilla: string | null;
  letra: string;
  hora_recepcion: string | null;
  hora_llamado: string | null;
  hora_fin_facturacion: string | null;
  duracion_atencion_seg: number | null;
  llamados_turno: number;
  estado: string;
}

export interface ProduccionFacturacionFacturadorRow {
  usuario_id: number;
  username: string;
  nombre_completo: string;
  activo: boolean;
  sedes_operadas: string[];
  ventanillas_operadas: string[];
  ubicacion_principal?: ProduccionFacturacionUbicacionRow | null;
  ubicaciones?: ProduccionFacturacionUbicacionRow[];
  pacientes_llamados: number;
  total_llamados: number;
  rellamados: number;
  facturados: number;
  no_presentados: number;
  tasa_efectividad_pct: number;
  tiempo_promedio_atencion_seg: number | null;
  tiempo_promedio_atencion_texto: string | null;
  tiempo_total_productivo_seg: number;
  tiempo_total_productivo_texto: string;
  tiempo_promedio_espera_seg: number | null;
  tiempo_promedio_espera_texto: string | null;
  primer_llamado: string | null;
  ultimo_llamado: string | null;
  duracion_jornada_seg: number | null;
  ritmo_pacientes_hora: number;
  cantidad_desconexiones: number;
  tiempo_total_desconexion_seg: number;
  tiempo_total_desconexion_texto: string;
  tiempo_efectivo_operacion_seg: number | null;
  tiempo_efectivo_operacion_texto: string | null;
  distribucion_horaria: ProduccionFacturacionHoraRow[];
  turnos_detalle: ProduccionFacturacionTurnoDetalle[];
  desconexiones_detalle: ProduccionFacturacionDesconexionDetalle[];
}

export interface ProduccionFacturacionKpis {
  total_facturadores: number;
  facturadores_activos: number;
  total_llamados_global: number;
  total_rellamados_global: number;
  total_facturados_global: number;
  total_no_presentados_global: number;
  promedio_atencion_global_seg: number | null;
  ritmo_promedio_global: number;
  total_desconexiones_global: number;
  tiempo_total_desconexion_global_seg: number;
}

export interface ProduccionFacturacionResponse {
  fecha_inicio: string;
  fecha_fin: string;
  timezone: string;
  kpis: ProduccionFacturacionKpis;
  facturadores: ProduccionFacturacionFacturadorRow[];
}

export interface ProduccionAutValorDestacado {
  valor: string | number | null;
  override: boolean;
}

export interface ProduccionAutCatalogoLetraRow {
  letra: string;
  entidad?: string | null;
  activa: boolean;
  origen?: string | null;
}

export interface ProduccionAutKpis {
  total_turnos_area: number;
  total_turnos_usuario: number;
  participacion_pct: number;
  cumplimiento_meta: number;
  turnos_pendientes_meta: number;
  gestion_tiempos_30_min_pct: number;
}

export interface MiProduccionAutorizacionesResponse {
  periodo: string;
  fecha_inicio: string;
  fecha_fin: string;
  anio_mes: string;
  usuario_id: number;
  usuario_nombre?: string | null;
  username?: string | null;
  solo_lectura?: boolean;
  kpis: ProduccionAutKpis & {
    total_turnos_usuario_mes: number;
    total_turnos_area_mes: number;
    porcentaje_participacion: number;
    promedio_minutos_atencion?: number | null;
  };
  datos_destacados: Record<string, ProduccionAutValorDestacado | number>;
  config: ProduccionAutorizacionesResponse["config"];
  turnos_por_dia: ProduccionAutorizacionesResponse["turnos_por_dia"];
  turnos_por_mes: ProduccionAutorizacionesResponse["turnos_por_mes"];
  letras_autorizaciones: ProduccionAutorizacionesResponse["letras_autorizaciones"];
  rangos_tiempo: ProduccionAutorizacionesResponse["rangos_tiempo"];
  dias_en_mes?: number;
}

export interface ProduccionAutorizacionesResponse {
  fecha_inicio: string;
  fecha_fin: string;
  anio_mes: string;
  mes_analisis: string;
  usuario_id: number | null;
  usuario_nombre: string | null;
  kpis: ProduccionAutKpis;
  datos_destacados: Record<string, ProduccionAutValorDestacado | number>;
  config: {
    dias_trabajo_presencial?: number;
    cumplimiento_mensual_meta?: number;
    meta_tiempos_gestion_sala_pct?: number;
  };
  dias_en_mes?: number;
  turnos_por_dia: { dia: number; cantidad: number }[];
  turnos_por_mes: { mes: number; mes_nombre: string; cantidad: number }[];
  catalogo_letras?: ProduccionAutCatalogoLetraRow[];
  letras_autorizaciones: {
    letra_id?: number;
    letra?: string;
    significado_entidad?: string;
    cantidad_turnos: number;
    promedio_minutos_atencion?: number | null;
  }[];
  rangos_tiempo: {
    rango: string;
    rango_key: string;
    cantidad: number;
    porcentaje: number;
    dentro_meta_30_min: boolean;
  }[];
  resumen_usuarios: {
    usuario_id: number;
    username: string;
    nombre: string;
    turnos_atendidos: number;
    participacion_pct: number;
    promedio_minutos_atencion?: number | null;
    pct_cumplimiento_30_min: number;
    turnos_cancelados: number;
  }[];
  operadores?: ProduccionFacturacionFacturadorRow[];
  usuarios_disponibles: { usuario_id: number; username: string; nombre: string }[];
}

export interface PromedioEspecialidadResponse {
  fecha_inicio: string;
  fecha_fin: string;
  sede_id: number | null;
  kpis: {
    total_fichas: number;
    total_llamados: number;
    llamados_ventanilla: number;
    llamados_medico: number;
    promedio_fichas_dia: number;
    promedio_llamados_dia: number;
    dias_rango: number;
    dias_con_operacion: number;
    especialidad_top_nombre: string | null;
    especialidad_top_ideesp: string | null;
    especialidad_top_promedio_fichas_dia: number | null;
  };
  especialidades: {
    ideesp: string;
    especialidad: string;
    total_fichas: number;
    total_llamados: number;
    llamados_ventanilla: number;
    llamados_medico: number;
    promedio_fichas_dia: number;
    promedio_llamados_dia: number;
    promedio_fichas_dia_activo: number;
    promedio_espera_min: number | null;
    porcentaje_participacion: number;
    detalle_diario: { fecha: string; fichas: number; llamados: number }[];
  }[];
  evolucion_diaria: { fecha: string; fichas: number; llamados: number }[];
  catalogo_especialidades: { ideesp: string; especialidad: string }[];
}

export type DigiturnoEstadisticasArea = "todos" | "facturacion" | "autorizaciones";

export interface DigiturnoEstadisticas {
  fecha_inicio: string;
  fecha_fin: string;
  area?: DigiturnoEstadisticasArea;
  total_emitidos: number;
  total_facturados: number;
  total_medico: number;
  total_no_presentado: number;
  total_anulados: number;
  promedio_espera_recepcion_a_llamado_min: number | null;
  promedio_atencion_facturacion_min: number | null;
  promedio_atencion_autorizaciones_min?: number | null;
  promedio_espera_fact_a_medico_min: number | null;
  promedio_ciclo_total_min: number | null;
  por_letra: { etiqueta?: string; detalle?: string; total?: number }[];
  por_prioridad: { etiqueta?: string; total?: number }[];
  por_ventanilla: {
    ventanilla_id?: number;
    ventanilla?: string;
    etiqueta?: string;
    sede?: string;
    sala?: string;
    total?: number;
  }[];
  por_hora: { hora?: number; etiqueta?: string; total?: number }[];
}

export interface ScreenStatusEvent {
  type: "screen_status";
  sala_id: number;
  online: boolean;
  active_screens: number;
}

export type MedicoWsMessage = ScreenStatusEvent | { type: "ping" } | { type: "pong" };

export interface AdminCitaHoyRow {
  hora: string;
  paciente: string;
  documento: string | null;
  eps: string | null;
  servicio: string | null;
  estado_cita: string;
  llamado_hoy: boolean;
  hora_llamado: string | null;
  pactid?: string | null;
  citcar?: string | null;
}

export interface AdminAgendaHoy {
  fecha: string;
  medico_nombre: string;
  username: string;
  consultorio_numero: string | null;
  consultorio_descripcion: string | null;
  total: number;
  llamadas_o_atendidas: number;
  pendientes: number;
  citas: AdminCitaHoyRow[];
}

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

export interface MonitoreoResumenEstados {
  en_atencion: number;
  cola_sin_llamar: number;
  pausa: number;
  disponible: number;
  desconectado: number;
}

export interface MonitoreoUsuarioCard {
  usuario_id: number;
  username: string;
  nombre_completo: string;
  rol: string;
  rol_corto: string;
  estado: string;
  estado_codigo: string;
  estado_desde: string | null;
  pausa_motivo: string | null;
  ficha_actual: string | null;
  fichas_en_cola: number;
  espera_mas_antigua_seg: number | null;
  cola_compartida: boolean;
  sede_nombre: string | null;
  piso_sala_nombre: string | null;
  ventanilla_nombre: string | null;
  ventanilla_resumen: string | null;
  ubicaciones_dia: unknown[];
  llamadas_dia: number;
  finalizadas_dia: number;
  no_asistio_dia: number;
  ultima_conexion: string | null;
}

export interface MonitoreoDiaResponse {
  fecha: string;
  es_hoy: boolean;
  server_now: string;
  resumen_estados: MonitoreoResumenEstados;
  usuarios: MonitoreoUsuarioCard[];
  sedes_disponibles: Array<{ sede_id: number; sede_nombre: string }>;
  pausas_historicas_disponibles: boolean;
}

export interface MonitoreoUbicacionLinea {
  sede_nombre?: string | null;
  piso_sala_nombre?: string | null;
  ventanilla_nombre?: string | null;
  ubicacion_linea?: string | null;
}

export interface MonitoreoUsuarioDetalleResponse {
  fecha: string;
  es_hoy: boolean;
  server_now: string;
  usuario_id: number;
  username: string;
  nombre_completo: string;
  rol: string;
  estado: string;
  estado_codigo: string;
  estado_desde: string | null;
  ubicaciones_dia: unknown[];
  ubicacion_actual: string | null;
  ubicacion_recorrido: string | null;
  cambio_ubicacion: boolean;
  kpis: Record<string, number | null>;
  ficha_actual: (MonitoreoUbicacionLinea & {
    turno_id?: number;
    codigo_ficha: string;
    estado: string;
    es_actual?: boolean;
  }) | null;
  fichas_dia: Array<
    MonitoreoUbicacionLinea & {
      turno_id: number;
      codigo_ficha: string;
      paciente_cedula?: string | null;
      estado: string;
      fecha_recepcion: string | null;
      fecha_llamado: string | null;
      fecha_inicio_atencion: string | null;
      fecha_fin_atencion: string | null;
      es_actual?: boolean;
    }
  >;
  cola_actual: Array<
    MonitoreoUbicacionLinea & {
      codigo_ficha: string;
      paciente_cedula?: string | null;
      espera_seg: number | null;
      prioridad_nombre?: string | null;
    }
  >;
  timeline: Array<
    MonitoreoUbicacionLinea & {
      instante: string;
      titulo: string;
      detalle: string | null;
      duracion_seg?: number | null;
    }
  >;
  episodios_sin_llamar: Array<
    MonitoreoUbicacionLinea & {
      detalle_legible: string;
      inicio?: string;
    }
  >;
  pausas_historicas_disponibles: boolean;
  auth_historial_disponible: boolean;
}
