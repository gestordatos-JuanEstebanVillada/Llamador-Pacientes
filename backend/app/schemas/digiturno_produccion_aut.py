from typing import Any

from pydantic import BaseModel, Field

from app.schemas.digiturno_produccion import ProduccionFacturacionFacturadorRow


class ProduccionAutValorDestacado(BaseModel):
    valor: Any = None
    override: bool = False


class ProduccionAutDatosDestacados(BaseModel):
    dias_trabajo_presencial: ProduccionAutValorDestacado
    mayor_cantidad_turnos: ProduccionAutValorDestacado
    dia_mayor_reporte: ProduccionAutValorDestacado
    menor_cantidad_turnos: ProduccionAutValorDestacado
    dia_menor_reporte: ProduccionAutValorDestacado
    promedio_turnos_dia: ProduccionAutValorDestacado
    turnos_cancelados: ProduccionAutValorDestacado
    cumplimiento_mensual_meta: ProduccionAutValorDestacado
    promedio_turnos_mes: ProduccionAutValorDestacado
    turnos_pendientes_meta: ProduccionAutValorDestacado
    estado_gestion_sala: ProduccionAutValorDestacado
    meta_tiempos_gestion_sala_pct: ProduccionAutValorDestacado
    gestion_tiempos_atencion_pct: ProduccionAutValorDestacado
    cumplimiento_oportunidad: ProduccionAutValorDestacado
    dias_con_atencion_en_rango: int = 0
    dias_en_rango_calendario: int = 0


class ProduccionAutDiaRow(BaseModel):
    dia: int
    cantidad: int


class ProduccionAutMesRow(BaseModel):
    mes: int
    mes_nombre: str
    cantidad: int


class ProduccionAutCatalogoLetraRow(BaseModel):
    letra: str
    entidad: str | None = None
    activa: bool
    origen: str | None = None


class ProduccionAutLetraRow(BaseModel):
    letra_id: int | None = None
    letra: str | None = None
    significado_entidad: str | None = None
    cantidad_turnos: int
    promedio_minutos_atencion: float | None = None
    origen: str | None = None


class ProduccionAutRangoRow(BaseModel):
    rango: str
    rango_key: str
    cantidad: int
    porcentaje: float
    dentro_meta_30_min: bool = False


class ProduccionAutResumenUsuario(BaseModel):
    usuario_id: int
    username: str
    nombre: str
    turnos_atendidos: int
    participacion_pct: float
    promedio_minutos_atencion: float | None = None
    pct_cumplimiento_30_min: float
    turnos_cancelados: int


class ProduccionAutUsuarioMini(BaseModel):
    usuario_id: int
    username: str
    nombre: str


class ProduccionAutKpis(BaseModel):
    total_turnos_area: int
    total_turnos_usuario: int
    participacion_pct: float
    cumplimiento_meta: int
    turnos_pendientes_meta: int
    gestion_tiempos_30_min_pct: float


class ProduccionAutConfigMini(BaseModel):
    dias_trabajo_presencial: int | float | None = None
    cumplimiento_mensual_meta: int | float | None = None
    meta_tiempos_gestion_sala_pct: float | None = None


class MiProduccionAutKpis(BaseModel):
    total_turnos_area: int
    total_turnos_usuario: int
    participacion_pct: float
    cumplimiento_meta: int
    turnos_pendientes_meta: int
    gestion_tiempos_30_min_pct: float
    total_turnos_usuario_mes: int
    total_turnos_area_mes: int
    porcentaje_participacion: float
    promedio_minutos_atencion: float | None = None


class MiProduccionAutorizacionesOut(BaseModel):
    periodo: str
    fecha_inicio: str
    fecha_fin: str
    anio_mes: str
    usuario_id: int
    usuario_nombre: str | None = None
    username: str | None = None
    solo_lectura: bool = True
    kpis: MiProduccionAutKpis
    datos_destacados: ProduccionAutDatosDestacados
    config: ProduccionAutConfigMini
    dias_en_mes: int = 31
    turnos_por_dia: list[ProduccionAutDiaRow]
    turnos_por_mes: list[ProduccionAutMesRow]
    letras_autorizaciones: list[ProduccionAutLetraRow]
    rangos_tiempo: list[ProduccionAutRangoRow]


class ProduccionAutorizacionesOut(BaseModel):
    fecha_inicio: str
    fecha_fin: str
    anio_mes: str
    mes_analisis: str
    usuario_id: int | None = None
    usuario_nombre: str | None = None
    kpis: ProduccionAutKpis
    datos_destacados: ProduccionAutDatosDestacados
    config: ProduccionAutConfigMini
    dias_en_mes: int = 31
    turnos_por_dia: list[ProduccionAutDiaRow]
    turnos_por_mes: list[ProduccionAutMesRow]
    catalogo_letras: list[ProduccionAutCatalogoLetraRow] = []
    letras_autorizaciones: list[ProduccionAutLetraRow]
    rangos_tiempo: list[ProduccionAutRangoRow]
    resumen_usuarios: list[ProduccionAutResumenUsuario]
    operadores: list[ProduccionFacturacionFacturadorRow] = Field(default_factory=list)
    usuarios_disponibles: list[ProduccionAutUsuarioMini]


class ProduccionAutLetrasBody(BaseModel):
    letras_activas: list[str] = Field(default_factory=list)


class ProduccionAutLetrasOut(BaseModel):
    catalogo_letras: list[ProduccionAutCatalogoLetraRow]


class ProduccionAutParametrosBody(BaseModel):
    anio_mes: str = Field(..., pattern=r"^\d{4}-\d{2}$")
    usuario_id: int | None = Field(None, ge=1)
    reset_overrides: bool = False
    dias_trabajo_presencial: int | None = Field(None, ge=1, le=31)
    cumplimiento_mensual_meta: int | None = Field(None, ge=0)
    meta_tiempos_gestion_sala_pct: float | None = Field(None, ge=0, le=100)
    mayor_cantidad_turnos_override: int | None = None
    dia_mayor_reporte_override: int | None = Field(None, ge=1, le=31)
    menor_cantidad_turnos_override: int | None = None
    dia_menor_reporte_override: int | None = Field(None, ge=1, le=31)
    promedio_turnos_dia_override: float | None = None
    turnos_cancelados_override: int | None = None
    promedio_turnos_mes_override: float | None = None
    turnos_pendientes_meta_override: int | None = None
    gestion_tiempos_atencion_pct_override: float | None = None
    estado_gestion_sala_override: str | None = Field(None, pattern=r"^(CUMPLE|NO_CUMPLE)$")
    cumplimiento_oportunidad_override: str | None = Field(None, pattern=r"^(CUMPLE|NO_CUMPLE)$")