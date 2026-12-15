from datetime import date, datetime

from pydantic import BaseModel, Field


class ProduccionFacturacionDesconexionDetalle(BaseModel):
    id: int
    motivo: str | None
    ventanilla: str
    sede: str
    fecha_iso: str | None = None
    fecha: str | None = None
    hora_inicio: datetime | None
    hora_fin: datetime | None
    duracion_seg: int | None
    duracion_texto: str | None
    en_curso: bool


class ProduccionFacturacionHoraRow(BaseModel):
    hora: str
    etiqueta: str | None = None
    llamados: int
    facturados: int


class ProduccionFacturacionUbicacionRow(BaseModel):
    fecha_iso: str | None = None
    fecha: str | None = None
    hora_inicio_estancia: str | None = None
    hora_fin_estancia: str | None = None
    sede_id: int | None = None
    sede_nombre: str
    sala_id: int | None = None
    sala_nombre: str
    ventanilla_id: int | None = None
    ventanilla_numero: str | None = None
    ventanilla: str | None = None
    llamados: int
    facturados: int
    no_presentados: int
    tiempo_productivo_seg: int


class ProduccionFacturacionTurnoDetalle(BaseModel):
    turno_id: int
    ficha: str
    paciente_nombre: str | None
    cedula: str
    sede: str
    sala: str
    ventanilla: str | None
    letra: str
    hora_recepcion: datetime | None
    hora_llamado: datetime | None
    hora_fin_facturacion: datetime | None
    duracion_atencion_seg: int | None
    llamados_turno: int
    estado: str


class ProduccionFacturacionFacturadorRow(BaseModel):
    usuario_id: int
    username: str
    nombre_completo: str
    activo: bool
    sedes_operadas: list[str]
    ventanillas_operadas: list[str]
    ubicacion_principal: ProduccionFacturacionUbicacionRow | None = None
    ubicaciones: list[ProduccionFacturacionUbicacionRow] = Field(default_factory=list)
    pacientes_llamados: int
    total_llamados: int
    rellamados: int
    facturados: int
    no_presentados: int
    tasa_efectividad_pct: float
    tiempo_promedio_atencion_seg: int | None
    tiempo_promedio_atencion_texto: str | None
    tiempo_total_productivo_seg: int
    tiempo_total_productivo_texto: str
    tiempo_promedio_espera_seg: int | None
    tiempo_promedio_espera_texto: str | None
    primer_llamado: str | None
    ultimo_llamado: str | None
    duracion_jornada_seg: int | None
    ritmo_pacientes_hora: float
    cantidad_desconexiones: int
    tiempo_total_desconexion_seg: int
    tiempo_total_desconexion_texto: str
    tiempo_efectivo_operacion_seg: int | None
    tiempo_efectivo_operacion_texto: str | None
    distribucion_horaria: list[ProduccionFacturacionHoraRow]
    turnos_detalle: list[ProduccionFacturacionTurnoDetalle]
    desconexiones_detalle: list[ProduccionFacturacionDesconexionDetalle]


class ProduccionFacturacionKpis(BaseModel):
    total_facturadores: int
    facturadores_activos: int
    total_llamados_global: int
    total_rellamados_global: int
    total_facturados_global: int
    total_no_presentados_global: int
    promedio_atencion_global_seg: int | None
    ritmo_promedio_global: float
    total_desconexiones_global: int
    tiempo_total_desconexion_global_seg: int


class ProduccionFacturacionOut(BaseModel):
    fecha_inicio: date
    fecha_fin: date
    timezone: str = Field(default="America/Bogota")
    kpis: ProduccionFacturacionKpis
    facturadores: list[ProduccionFacturacionFacturadorRow]