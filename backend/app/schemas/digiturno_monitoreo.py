from datetime import date, datetime

from pydantic import BaseModel, Field


class MonitoreoUbicacionOut(BaseModel):
    sede_id: int | None = None
    sede_nombre: str | None = None
    sala_id: int | None = None
    piso_sala_nombre: str | None = None
    ventanilla_id: int | None = None
    ventanilla_nombre: str | None = None
    desde: datetime | None = None
    hasta: datetime | None = None


class MonitoreoUsuarioCardOut(BaseModel):
    usuario_id: int
    username: str
    nombre_completo: str
    rol: str
    rol_corto: str
    estado: str
    estado_codigo: str
    estado_desde: datetime | None = None
    pausa_motivo: str | None = None
    ficha_actual: str | None = None
    fichas_en_cola: int = 0
    espera_mas_antigua_seg: int | None = None
    cola_compartida: bool = False
    sede_nombre: str | None = None
    piso_sala_nombre: str | None = None
    ventanilla_nombre: str | None = None
    ventanilla_resumen: str | None = None
    ubicaciones_dia: list[MonitoreoUbicacionOut] = Field(default_factory=list)
    llamadas_dia: int = 0
    finalizadas_dia: int = 0
    no_asistio_dia: int = 0
    ultima_conexion: datetime | None = None


class MonitoreoResumenEstadosOut(BaseModel):
    en_atencion: int = 0
    cola_sin_llamar: int = 0
    pausa: int = 0
    disponible: int = 0
    desconectado: int = 0


class MonitoreoSedeSelectOut(BaseModel):
    sede_id: int
    sede_nombre: str


class MonitoreoDiaOut(BaseModel):
    fecha: date
    es_hoy: bool
    server_now: datetime
    resumen_estados: MonitoreoResumenEstadosOut
    usuarios: list[MonitoreoUsuarioCardOut]
    sedes_disponibles: list[MonitoreoSedeSelectOut] = Field(default_factory=list)
    pausas_historicas_disponibles: bool = True


class MonitoreoFichaDiaOut(BaseModel):
    turno_id: int
    codigo_ficha: str
    paciente_cedula: str | None = None
    paciente_nombre: str | None = None
    sede_nombre: str | None = None
    piso_sala_nombre: str | None = None
    ventanilla_nombre: str | None = None
    ubicacion_linea: str | None = None
    fecha_recepcion: datetime | None = None
    fecha_llamado: datetime | None = None
    fecha_inicio_atencion: datetime | None = None
    fecha_fin_atencion: datetime | None = None
    duracion_atencion_seg: int | None = None
    estado: str
    es_actual: bool = False


class MonitoreoColaEsperaOut(BaseModel):
    codigo_ficha: str
    paciente_cedula: str = ""
    fecha_recepcion: datetime | None = None
    espera_seg: int | None = None
    sede_nombre: str | None = None
    piso_sala_nombre: str | None = None
    ventanilla_nombre: str | None = None
    ubicacion_linea: str | None = None
    prioridad_nombre: str | None = None


class MonitoreoTimelineItemOut(BaseModel):
    instante: datetime
    tipo: str
    titulo: str
    detalle: str | None = None
    duracion_seg: int | None = None
    sede_nombre: str | None = None
    piso_sala_nombre: str | None = None
    ventanilla_nombre: str | None = None
    ubicacion_linea: str | None = None


class MonitoreoEpisodioOut(BaseModel):
    inicio: datetime
    fin: datetime | None = None
    duracion_seg: int = 0
    fichas_max: int = 0
    motivo_corte: str
    detalle_legible: str
    sede_nombre: str | None = None
    piso_sala_nombre: str | None = None
    ventanilla_nombre: str | None = None
    ubicacion_linea: str | None = None


class MonitoreoUsuarioDetalleOut(BaseModel):
    fecha: date
    es_hoy: bool
    server_now: datetime
    usuario_id: int
    username: str
    nombre_completo: str
    rol: str
    estado: str
    estado_codigo: str
    estado_desde: datetime | None = None
    ubicaciones_dia: list[MonitoreoUbicacionOut] = Field(default_factory=list)
    ubicacion_actual: str | None = None
    ubicacion_recorrido: str | None = None
    cambio_ubicacion: bool = False
    kpis: dict[str, int | float | None]
    ficha_actual: MonitoreoFichaDiaOut | None = None
    fichas_dia: list[MonitoreoFichaDiaOut] = Field(default_factory=list)
    cola_actual: list[MonitoreoColaEsperaOut] = Field(default_factory=list)
    timeline: list[MonitoreoTimelineItemOut] = Field(default_factory=list)
    episodios_sin_llamar: list[MonitoreoEpisodioOut] = Field(default_factory=list)
    pausas_historicas_disponibles: bool = True
    auth_historial_disponible: bool = True