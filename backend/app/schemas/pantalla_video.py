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