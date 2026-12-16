from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field


def _coerce_activo(value: object) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, int):
        return value == 1
    return bool(value)


ActiveBool = Annotated[bool, BeforeValidator(_coerce_activo)]


class MessageOut(BaseModel):
    message: str


class SedeBase(BaseModel):
    nombre: str = Field(..., min_length=1, max_length=200)
    activo: ActiveBool = True


class SedeOut(SedeBase):
    id: int
    fecha_creacion: datetime | None = None

    model_config = {"from_attributes": True}


class SalaBase(BaseModel):
    sede_id: int
    nombre: str = Field(..., min_length=1, max_length=200)
    activo: ActiveBool = True


class SalaOut(SalaBase):
    id: int
    fecha_creacion: datetime | None = None

    model_config = {"from_attributes": True}


class ConsultorioBase(BaseModel):
    sala_id: int
    numero: str = Field(..., min_length=1, max_length=50)
    descripcion: str | None = None
    activo: ActiveBool = True


class ConsultorioOut(ConsultorioBase):
    id: int
    fecha_creacion: datetime | None = None
    sala_nombre: str = ""
    sede_id: int | None = None
    sede_nombre: str = ""

    model_config = {"from_attributes": True}


ModoVisualizacion = Literal["LLAMADOR", "DIGITURNO", "AMBOS"]


class PantallaWrite(BaseModel):
    nombre: str = Field(..., min_length=1, max_length=200)
    codigo: str = Field(..., min_length=1, max_length=100)
    activo: ActiveBool = True
    modo_visualizacion: ModoVisualizacion = "LLAMADOR"


class PantallaOut(PantallaWrite):
    id: int
    fecha_creacion: datetime | None = None

    model_config = {"from_attributes": True}


class PantallaModoUpdate(BaseModel):
    modo_visualizacion: ModoVisualizacion | None = None
    modo: str | None = None

    def resolved_modo(self) -> ModoVisualizacion:
        raw = self.modo_visualizacion or self.modo
        if not raw:
            raise ValueError("modo_visualizacion o modo es obligatorio")
        m = str(raw).strip().upper()
        if m not in ("LLAMADOR", "DIGITURNO", "AMBOS"):
            raise ValueError("Modo de visualización inválido")
        return m  # type: ignore[return-value]


# Alias retrocompatible (admin ya no envía sala_id)
PantallaBase = PantallaWrite


class MedicoBase(BaseModel):
    nombre: str = Field(..., min_length=1, max_length=200)
    activo: ActiveBool = True


class MedicoOut(MedicoBase):
    id: int
    fecha_creacion: datetime | None = None

    model_config = {"from_attributes": True}


class UsuarioCreate(BaseModel):
    username: str = Field(..., min_length=3, max_length=100)
    password: str = Field(..., min_length=6, max_length=128)
    rol: str = Field(
        ...,
        pattern="^(ADMIN|GESTOR|MEDICO|PANTALLA|RECEPCION|FACTURACION|AUTORIZACIONES)$",
    )
    medico_id: int | None = None
    medico_nombre: str | None = None
    activo: bool = True
    modulos_permitidos: list[str] | None = None


class UsuarioUpdate(BaseModel):
    username: str | None = Field(None, min_length=3, max_length=100)
    password: str | None = Field(None, min_length=6, max_length=128)
    rol: str | None = Field(
        None,
        pattern="^(ADMIN|GESTOR|MEDICO|PANTALLA|RECEPCION|FACTURACION|AUTORIZACIONES)$",
    )
    medico_id: int | None = None
    medico_nombre: str | None = None
    activo: bool | None = None
    modulos_permitidos: list[str] | None = None


class UsuarioOut(BaseModel):
    id: int
    username: str
    rol: str
    medico_id: int | None
    activo: bool
    medico_nombre: str | None = None
    idemed: str | None = None
    modulos_permitidos: list[str] = []

    model_config = {"from_attributes": True}


class MedicoPresenceIn(BaseModel):
    sede_id: int
    sala_id: int
    consultorio_id: int


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    rol: str
    username: str
    medico_id: int | None = None
    medico_nombre: str | None = None
    modulos_permitidos: list[str] = []


class CallCreate(BaseModel):
    consultorio_id: int
    paciente_nombre: str = Field(..., min_length=1, max_length=300)


class CurrentCallOut(BaseModel):
    call_id: int
    paciente_nombre: str
    consultorio_numero: str
    sala_nombre: str
    sede_nombre: str
    fecha_llamada: datetime
    fecha_expiracion: datetime
    ttl_seconds: int


class LlamadoMedicoHistorialOut(BaseModel):
    """Últimos llamados médicos del día para hidratar pantalla / historial."""

    call_id: int
    paciente_nombre: str
    consultorio_numero: str
    sala_nombre: str
    sede_nombre: str
    fecha_llamada: datetime
    fecha_expiracion: datetime


class DashboardMetrics(BaseModel):
    llamadas_hoy: int
    llamadas_semana: int
    pantallas_activas: int
    sedes_activas: int
    llamadas_por_sede: list[dict]


class HourlyCallPoint(BaseModel):
    hour: int
    label: str
    total: int


class TopDoctorPoint(BaseModel):
    medico_id: int
    medico_nombre: str
    total: int


class DashboardSummaryOut(BaseModel):
    fecha_referencia: date
    fecha_inicio: date
    fecha_fin: date
    fecha_hoy: date
    fecha_hoy_formateada: str
    llamadas_rango: int
    dias_rango: int
    llamadas_hoy: int
    llamadas_semana: int
    pantallas_activas: int
    medicos_activos_hoy: int


class FlujoPorHoraOut(BaseModel):
    fecha: date
    llamadas_por_hora: list[HourlyCallPoint]


class TopMedicosOut(BaseModel):
    fecha: date
    top_medicos: list[TopDoctorPoint]


class MedicoCallTodayRowOut(BaseModel):
    fecha_llamada: datetime
    paciente_nombre: str
    consultorio_numero: str
    estado: str


class CitaHoyRowOut(BaseModel):
    hora: str
    pactid: str | None = None
    citcar: str | None = None
    nombre: str
    pacsex: str | None = None
    citest: str


class CitasHoyOut(BaseModel):
    fecha: date
    username: str
    data: list[CitaHoyRowOut]


class AdminCitaHoyRowOut(BaseModel):
    hora: str
    paciente: str
    documento: str | None = None
    eps: str | None = None
    servicio: str | None = None
    estado_cita: str
    llamado_hoy: bool
    hora_llamado: str | None = None
    pactid: str | None = None
    citcar: str | None = None


class AdminAgendaHoyOut(BaseModel):
    fecha: date
    medico_nombre: str
    username: str
    consultorio_numero: str | None = None
    consultorio_descripcion: str | None = None
    total: int
    llamadas_o_atendidas: int
    pendientes: int
    citas: list[AdminCitaHoyRowOut]


class MedicoCallsTodayOut(BaseModel):
    fecha: date
    data: list[MedicoCallTodayRowOut]
    total_records: int
    current_page: int
    total_pages: int


class DoctorCallRowOut(BaseModel):
    fecha_llamada: datetime
    paciente_nombre: str
    consultorio_numero: str
    sala_nombre: str
    estado: str


class DoctorDashboardOut(BaseModel):
    medico_id: int
    medico_nombre: str
    fecha: date
    total_records: int
    current_page: int
    total_pages: int
    data: list[DoctorCallRowOut]


class MedicoProduccionRowOut(BaseModel):
    medico_id: int
    medico_nombre: str
    activo: bool
    total_llamadas: int
    promedio_diario: float


class ProduccionDashboardOut(BaseModel):
    start_date: date
    end_date: date
    dias_en_rango: int
    medicos: list[MedicoProduccionRowOut]


class AuditoriaRowOut(BaseModel):
    id: int
    usuario_id: int | None
    nombre_usuario: str
    rol_usuario: str
    modulo: str
    accion: str
    detalles: str | None
    fecha: datetime

    model_config = {"from_attributes": True}


class AuditoriaListOut(BaseModel):
    data: list[AuditoriaRowOut]
    total_records: int
    current_page: int
    total_pages: int


class UsuarioFiltroOut(BaseModel):
    id: int
    nombre: str
