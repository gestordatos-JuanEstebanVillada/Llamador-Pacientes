from __future__ import annotations

from datetime import date

from pydantic import BaseModel, Field


class EspecialidadCatalogoItem(BaseModel):
    ideesp: str
    especialidad: str


class EspecialidadDetalleDia(BaseModel):
    fecha: str
    fichas: int = 0
    llamados: int = 0


class EspecialidadFila(BaseModel):
    ideesp: str
    especialidad: str
    total_fichas: int
    total_llamados: int
    llamados_ventanilla: int
    llamados_medico: int
    promedio_fichas_dia: float
    promedio_llamados_dia: float
    promedio_fichas_dia_activo: float
    promedio_espera_min: float | None = None
    porcentaje_participacion: float
    detalle_diario: list[EspecialidadDetalleDia] = Field(default_factory=list)


class PromedioEspecialidadKpis(BaseModel):
    total_fichas: int
    total_llamados: int
    llamados_ventanilla: int
    llamados_medico: int
    promedio_fichas_dia: float
    promedio_llamados_dia: float
    dias_rango: int
    dias_con_operacion: int
    especialidad_top_nombre: str | None = None
    especialidad_top_ideesp: str | None = None
    especialidad_top_promedio_fichas_dia: float | None = None


class EvolucionDiariaRow(BaseModel):
    fecha: str
    fichas: int
    llamados: int


class PromedioEspecialidadOut(BaseModel):
    fecha_inicio: date
    fecha_fin: date
    sede_id: int | None = None
    kpis: PromedioEspecialidadKpis
    especialidades: list[EspecialidadFila]
    evolucion_diaria: list[EvolucionDiariaRow]
    catalogo_especialidades: list[EspecialidadCatalogoItem]