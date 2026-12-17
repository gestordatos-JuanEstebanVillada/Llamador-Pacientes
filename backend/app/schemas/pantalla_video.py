from typing import Literal

from pydantic import BaseModel, Field


PantallaVideoTipo = Literal["default", "youtube"]


class PantallaVideoConfigOut(BaseModel):
    tipo: PantallaVideoTipo = "default"
    url: str = ""
    youtube_id: str = ""
    nombre_archivo: str = ""
    actualizado_en: str = ""


class PantallaVideoYoutubeIn(BaseModel):
    url: str = Field(min_length=1, max_length=2000)


class PantallaVideoGlobalIn(BaseModel):
    url: str | None = Field(default=None, max_length=2000)
    use_default: bool = False
    limpiar_personalizados: bool = False


class PantallaVideoPantallaIn(BaseModel):
    url: str | None = Field(default=None, max_length=2000)
    use_default: bool = False
    inherit_global: bool = False


class PantallaVideoDefaultMetaOut(BaseModel):
    tipo: PantallaVideoTipo = "default"
    url: str = ""
    youtube_id: str = ""
    nombre_archivo: str = ""
    actualizado_en: str = ""
    updated_at: str = ""
    updated_by: str = ""


class PantallaVideoRowOut(BaseModel):
    usuario_id: int
    username: str
    rol: str
    en_linea: bool
    sede_id: int | None = None
    sede_nombre: str | None = None
    sala_id: int | None = None
    sala_nombre: str | None = None
    modo_pantalla: str | None = None
    ultima_conexion: str | None = None
    es_personalizado: bool
    video_efectivo: PantallaVideoConfigOut
    updated_at: str = ""


class PantallaVideoResumenOut(BaseModel):
    total_pantallas: int
    en_linea: int
    con_video_personalizado: int
    usando_global: int


class PantallaVideoAdminOut(BaseModel):
    default_video: PantallaVideoDefaultMetaOut
    pantallas: list[PantallaVideoRowOut]
    resumen: PantallaVideoResumenOut