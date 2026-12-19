from __future__ import annotations

from pydantic import BaseModel, Field


class RecepcionUsuarioConfigEntry(BaseModel):
    todas_sedes_salas: bool = True
    sedes_permitidas: list[int] = Field(default_factory=list)
    salas_permitidas: list[int] = Field(default_factory=list)
    pedir_cedula: bool = True
    actualizado_por: str | None = None
    actualizado_en: str | None = None


class RecepcionSalaCatalogoOut(BaseModel):
    id: int
    nombre: str
    sede_id: int
    activo: bool = True


class RecepcionSedeCatalogoOut(BaseModel):
    id: int
    nombre: str
    activo: bool = True
    salas: list[RecepcionSalaCatalogoOut] = Field(default_factory=list)


class RecepcionUsuarioAdminRowOut(BaseModel):
    id: int
    username: str
    nombre: str | None = None
    config: RecepcionUsuarioConfigEntry
    es_personalizado: bool
    sin_accesos_activos: bool = False
    resumen_acceso: str


class RecepcionUsuariosAdminListOut(BaseModel):
    usuarios: list[RecepcionUsuarioAdminRowOut]
    catalogo_sedes: list[RecepcionSedeCatalogoOut]
    total_recepcion: int
    total_pedir_cedula: int
    total_restriccion_personalizada: int


class RecepcionUsuarioConfigSaveIn(BaseModel):
    todas_sedes_salas: bool = True
    sedes_permitidas: list[int] = Field(default_factory=list)
    salas_permitidas: list[int] = Field(default_factory=list)
    pedir_cedula: bool = True


class RecepcionMiConfigOut(BaseModel):
    todas_sedes_salas: bool = True
    sedes_permitidas: list[int] = Field(default_factory=list)
    salas_permitidas: list[int] = Field(default_factory=list)
    pedir_cedula: bool = True
    sin_accesos_activos: bool = False
    sedes: list[RecepcionSedeCatalogoOut] = Field(default_factory=list)