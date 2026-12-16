"""Promedio por especialidad — admin Digiturno."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth.deps import require_admin_panel
from app.database import get_db
from app.schemas.digiturno_especialidad import PromedioEspecialidadOut
from app.services import digiturno_especialidad_service as svc

router = APIRouter(
    prefix="/api/admin/digiturno/promedio-especialidad",
    tags=["digiturno-promedio-especialidad"],
)


@router.get("", response_model=PromedioEspecialidadOut)
def get_promedio_especialidad(
    fecha_inicio: date | None = Query(None),
    fecha_fin: date | None = Query(None),
    sede_id: int | None = Query(None, ge=1),
    especialidad: str | None = Query(None, max_length=200),
    db: Session = Depends(get_db),
    _: object = Depends(require_admin_panel),
):
    data = svc.promedio_especialidad(
        db,
        fecha_inicio=fecha_inicio,
        fecha_fin=fecha_fin,
        sede_id=sede_id,
        especialidad=especialidad,
    )
    return PromedioEspecialidadOut(**data)