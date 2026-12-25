from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, Field

from app.schemas.common import ActiveBool, LlamadoMedicoHistorialOut


class PrioridadBase(BaseModel):
    nombre: str = Field(..., min_length=1, max_length=150)
    nivel_prioridad: int = Field(..., ge=1, le=999)
    activo: ActiveBool = True


class PrioridadOut(PrioridadBase):
    id: int
    fecha_creacion: datetime | None = None

    model_config = {"from_attributes": True}


class PrioridadUpdate(BaseModel):
    nombre: str | None = Field(None, min_length=1, max_length=150)
    nivel_prioridad: int | None = Field(None, ge=1, le=999)
    activo: ActiveBool | None = None


class PrioridadDeleteOut(BaseModel):
    ok: bool = True
    id: int


class LetraBase(BaseModel):
    sede_id: int | None = None
    letra: str = Field(..., min_length=1, max_length=10)
    nombre_eps: str = Field(..., min_length=1, max_length=200)
    activo: ActiveBool = True


class LetraOut(LetraBase):
    id: int
    sede_nombre: str = ""
    fecha_creacion: datetime | None = None

    model_config = {"from_attributes": True}


class LetraUpdate(BaseModel):
    letra: str | None = Field(None, min_length=1, max_length=10)
    nombre_eps: str | None = Field(None, min_length=1, max_length=200)
    activo: ActiveBool | None = None


class LetraDeleteOut(BaseModel):
    ok: bool = True
    id: int


class VentanillaBase(BaseModel):
    sala_id: int
    numero: str = Field(..., min_length=1, max_length=50)
    descripcion: str | None = None
    activo: ActiveBool = True


class VentanillaUpdate(BaseModel):
    sala_id: int | None = None
    numero: str | None = Field(None, min_length=1, max_length=50)
    descripcion: str | None = None
    activo: ActiveBool | None = None


class VentanillaOut(VentanillaBase):
    id: int
    usuario_actual_username: str | None = None
    fecha_creacion: datetime | None = None
    ocupada: bool = False
    operador_sin_conexion: bool = False
    usuario_id: int | None = None
    usuario_nombre: str | None = None
    username: str | None = None
    en_pausa: bool = False
    hora_conexion: str | None = None
    llamado_automatico: bool = False
    tiempo_espera_segundos: int = 15

    model_config = {"from_attributes": True}


class VentanillaLlamadoAutomaticoUpdate(BaseModel):
    llamado_automatico: bool
    tiempo_espera_segundos: int = Field(15, ge=3, le=7200)


class VentanillaAutoResetConfigOut(BaseModel):
    activo: bool
    ultimo_reset_fecha: str | None = None
    ultimo_reset_ts: str | None = None
    ultimo_reset_cantidad: int = 0
    proximo_reset_ts: str | None = None
    server_now: str


class VentanillaAutoResetConfigUpdate(BaseModel):
    activo: bool


class TurnoCreate(BaseModel):
    sede_id: int
    sala_id: int
    letra_id: int
    prioridad_id: int
    tiene_tiempo_limite: bool = False
    paciente_cedula: str = Field(default="", max_length=50)
    paciente_nombre: str | None = Field(None, max_length=300)
    observaciones: str | None = Field(None, max_length=1000)


class TurnoReasignarLetra(BaseModel):
    nueva_letra_id: int
    nueva_prioridad_id: int | None = None
    motivo: str | None = Field(None, max_length=500)


class TurnoReasignarVentanilla(BaseModel):
    nueva_ventanilla_id: int
    motivo: str | None = Field(None, max_length=500)


class TurnoReasignarDestino(BaseModel):
    sala_destino_id: int
    ventanilla_destino_id: int | None = None
    motivo: str | None = Field(None, max_length=500)


class VentanillaDestinoOut(BaseModel):
    id: int
    numero: str
    descripcion: str | None = None


class SalaDestinoReasignacionOut(BaseModel):
    sala_id: int
    sala_nombre: str
    ventanillas: list[VentanillaDestinoOut] = []


class DestinosReasignacionOut(BaseModel):
    sede_id: int
    sede_nombre: str = ""
    salas: list[SalaDestinoReasignacionOut] = []


class TurnoLlamarBody(BaseModel):
    ventanilla_id: int


class FacturacionReattachBody(BaseModel):
    ventanilla_id: int = Field(..., ge=1)
    sede_id: int = Field(..., ge=1)
    sala_id: int = Field(..., ge=1)
    tab_id: str | None = Field(None, max_length=64)


class FacturacionPagehideBody(BaseModel):
    tab_id: str = Field(..., min_length=8, max_length=64)


class FacturacionEstadoConexionBody(BaseModel):
    ventanilla_id: int
    sede_id: int
    sala_id: int
    desconectado: bool
    motivo: str | None = None


class FacturacionEstadoConexionOut(BaseModel):
    desconectado: bool
    motivo: str | None = None
    hora_inicio: datetime | None = None
    ventanilla_id: int | None = None
    sede_id: int | None = None
    sala_id: int | None = None
    llamado_automatico: bool = False
    tiempo_espera_segundos: int = 15


class LiberarAtrapadosOut(BaseModel):
    liberados: int
    fichas: list[str]
    mensaje: str


class LetraAsignadaMiniOut(BaseModel):
    id: int
    letra: str
    nombre_eps: str


class VentanillaAsignacionOut(BaseModel):
    id: int
    numero: str
    descripcion: str | None = None
    letras_asignadas: list[LetraAsignadaMiniOut] = []


class AsignacionVentanillasOut(BaseModel):
    letras_catalogo: list[LetraAsignadaMiniOut] = []
    ventanillas: list[VentanillaAsignacionOut] = []


class RecepcionPuestoBase(BaseModel):
    sala_id: int
    nombre: str = Field(..., min_length=1, max_length=50)
    activo: ActiveBool = True


class RecepcionPuestoUpdate(BaseModel):
    sala_id: int | None = None
    nombre: str | None = Field(None, min_length=1, max_length=50)
    activo: ActiveBool | None = None


class RecepcionPuestoOut(BaseModel):
    id: int
    sala_id: int
    nombre: str
    activo: bool
    descripcion: str | None = None
    fecha_creacion: datetime | None = None
    letras_asignadas: list[LetraAsignadaMiniOut] = []
    usuario_actual_username: str | None = None
    ocupada: bool = False


class AsignacionRecepcionesOut(BaseModel):
    letras_catalogo: list[LetraAsignadaMiniOut] = []
    recepciones: list[VentanillaAsignacionOut] = []


class RecepcionOperativaOut(BaseModel):
    sede_id: int
    sala_id: int
    puestos: list[RecepcionPuestoOut] = []


class RecepcionLetrasDisponiblesOut(BaseModel):
    sede_id: int
    sala_id: int
    letras: list[LetraAsignadaMiniOut] = []
    sin_asignacion: bool = False


class VentanillaResumenAsignacionOut(BaseModel):
    id: int
    numero: str
    descripcion: str | None = None
    letras: list[LetraAsignadaMiniOut] = []


class SalaAsignacionResumenOut(BaseModel):
    sala_id: int
    sala_nombre: str
    total_ventanillas: int
    ventanillas: list[VentanillaResumenAsignacionOut] = []


class SedeAsignacionResumenOut(BaseModel):
    sede_id: int
    sede_nombre: str
    total_ventanillas: int
    salas: list[SalaAsignacionResumenOut] = []


class AsignacionResumenTotalesOut(BaseModel):
    total_sedes: int
    total_salas: int
    total_ventanillas: int
    ventanillas_configuradas: int
    ventanillas_pendientes: int
    total_letras_activas: int


class AsignacionVentanillasResumenOut(BaseModel):
    totales: AsignacionResumenTotalesOut
    sedes: list[SedeAsignacionResumenOut] = []


class VentanillaLetrasBody(BaseModel):
    letra_id: int | None = None
    letra_ids: list[int] | None = None


class TurnoOut(BaseModel):
    id: int
    sede_id: int
    sala_id: int
    letra_id: int
    prioridad_id: int
    fecha_operacion: date
    numero_ficha: int
    codigo_ficha: str
    paciente_cedula: str
    paciente_nombre: str | None
    ventanilla_id: int | None
    estado: str
    fecha_recepcion: datetime
    fecha_llamado_fact: datetime | None
    fecha_inicio_fact: datetime | None = None
    fecha_fin_fact: datetime | None = None
    fecha_expiracion_tv: datetime | None
    prioridad_nombre: str = ""
    prioridad_etiqueta: str | None = None
    tiene_tiempo_limite: bool = False
    es_prioritaria: bool = False
    letra: str = ""
    nombre_eps: str = ""
    ventanilla_numero: str | None = None
    ventanilla_nombre: str | None = None
    minutos_espera: float | None = None
    observaciones: str | None = None
    sala_nombre: str = ""
    es_reasignado: bool = False
    sala_origen_nombre: str | None = None
    ventanilla_origen_nombre: str | None = None
    ventanilla_destino_id: int | None = None
    ventanilla_destino_nombre: str | None = None
    segundos_en_atencion: int | None = None

    model_config = {"from_attributes": True}


class ColaFacturacionOut(BaseModel):
    turnos: list[TurnoOut] = []
    letras_asignadas: list[LetraAsignadaMiniOut] = []
    sin_letras_asignadas: bool = False


class CitaCncitOut(BaseModel):
    hora: str = ""
    estado: str | None = None
    medico: str | None = None
    especialidad: str | None = None
    medico_nombre: str | None = None
    especialidad_nombre: str | None = None
    citres: str | None = None
    fecha: str = ""
    servicio: str | None = None
    sede_codigo: str | None = None
    sede_nombre: str | None = None


class PacienteConsultaOut(BaseModel):
    encontrado: bool
    cedula: str
    tipo_documento: str | None = None
    paciente_nombre: str | None = None
    nombre_completo: str | None = None
    sexo: str | None = None
    fecha_nacimiento: str | None = None
    edad: int | None = None
    eps: str | None = None
    citas: list[CitaCncitOut] = []
    tiene_cita_hoy: bool = False
    detalle_cita: dict | None = None


class ColaItemOut(TurnoOut):
    pass


class DigiturnoLlamadoOut(BaseModel):
    turno_id: int
    codigo_ficha: str
    ventanilla_numero: str
    paciente_nombre: str | None
    prioridad_nombre: str
    fecha_expiracion_tv: datetime


class LlamadoActivoOut(BaseModel):
    turno_id: int
    codigo_ficha: str
    ventanilla_numero: str
    paciente_nombre: str | None
    prioridad_nombre: str
    fecha_expiracion_tv: datetime
    rol_llamado: str | None = None


class UltimoLlamadoOut(BaseModel):
    codigo_ficha: str
    ventanilla_numero: str | None
    paciente_nombre: str | None
    prioridad_nombre: str
    fecha_llamado_fact: datetime | None


class PantallaDigiturnoEstadoOut(BaseModel):
    modo_visualizacion: str
    llamado_activo: LlamadoActivoOut | None
    ultimos_llamados: list[UltimoLlamadoOut]
    en_espera_count: int
    llamados_medicos: list[LlamadoMedicoHistorialOut] = Field(default_factory=list)


class EstadisticasDigiturnoOut(BaseModel):
    fecha_inicio: date
    fecha_fin: date
    area: str = "todos"
    total_emitidos: int
    total_facturados: int
    total_medico: int
    total_no_presentado: int
    total_anulados: int
    promedio_espera_recepcion_a_llamado_min: float | None
    promedio_atencion_facturacion_min: float | None
    promedio_atencion_autorizaciones_min: float | None = None
    promedio_espera_fact_a_medico_min: float | None
    promedio_ciclo_total_min: float | None
    por_letra: list[dict]
    por_prioridad: list[dict]
    por_ventanilla: list[dict]
    por_hora: list[dict]