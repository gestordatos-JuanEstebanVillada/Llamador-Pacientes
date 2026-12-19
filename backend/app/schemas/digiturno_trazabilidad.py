from datetime import date, datetime

from pydantic import BaseModel, computed_field


class TrazabilidadKpisOut(BaseModel):
    total_fichas_emitidas: int
    total_llamados_medico: int
    promedio_recepcion_facturacion_seg: float | None
    promedio_facturacion_medico_seg: float | None
    promedio_total_seg: float | None


class TrazabilidadPorDiaRow(BaseModel):
    fecha: date
    pacientes: int
    promedio_recepcion_facturacion_seg: float | None
    promedio_facturacion_medico_seg: float | None
    promedio_total_seg: float | None


class TrazabilidadPorMedicoRow(BaseModel):
    medico_id: int | None
    medico_nombre: str
    usuario_username: str | None
    idemed: str | None = None
    sede_nombre: str | None
    pacientes_llamados: int
    promedio_espera_fact_medico_seg: float | None
    min_espera_fact_medico_seg: float | None
    max_espera_fact_medico_seg: float | None


class TrazabilidadResumenOut(BaseModel):
    fecha_inicio: date
    fecha_fin: date
    kpis: TrazabilidadKpisOut
    por_dia: list[TrazabilidadPorDiaRow]
    por_medico: list[TrazabilidadPorMedicoRow]


class TrazabilidadPacienteRow(BaseModel):
    turno_id: int
    ficha: str
    paciente_nombre: str | None
    cedula: str
    sede_nombre: str
    sala_nombre: str = ""
    letra: str = ""
    eps_nombre: str = ""
    prioridad_nombre: str = ""
    ventanilla_nombre: str | None = None
    recepcionista_usuario: str | None = None
    recepcionista_nombre: str | None = None
    facturador_usuario: str | None = None
    facturador_nombre: str | None = None
    facturador_rol: str | None = None
    consultorio_nombre: str | None = None
    hora_recepcion: datetime | None
    hora_facturacion: datetime | None
    hora_inicio_facturacion: datetime | None = None
    hora_fin_facturacion: datetime | None = None
    hora_llamado_medico: datetime | None
    hora_fin_atencion: datetime | None = None
    demora_recepcion_facturacion_seg: int | None
    tiempo_atencion_facturacion_seg: int | None = None
    demora_facturacion_medico_seg: int | None
    tiempo_total_seg: int | None
    tiempo_total_ciclo_seg: int | None = None
    medico_id: int | None
    medico_nombre: str | None
    rol_atencion: str | None = None
    flujo_rol: str | None = None
    estado_trazabilidad: str
    origen_atencion: str | None = None
    citest: str | None = None
    cithor_texto: str | None = None
    citdur_texto: str | None = None
    aviso_blindaje: str | None = None
    llamado_previo: bool | None = None


class TrazabilidadPacientesPorCedulaOut(BaseModel):
    data: list[TrazabilidadPacienteRow]


class TrazabilidadPacientesOut(BaseModel):
    page: int
    page_size: int
    total_records: int
    total_pages: int
    data: list[TrazabilidadPacienteRow]

    @computed_field  # type: ignore[prop-decorator]
    @property
    def items(self) -> list[TrazabilidadPacienteRow]:
        return self.data

    @computed_field  # type: ignore[prop-decorator]
    @property
    def total(self) -> int:
        return self.total_records