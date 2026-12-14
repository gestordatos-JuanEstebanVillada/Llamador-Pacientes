from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.auth.deps import require_admin
from app.database import get_db
from app.models.entities import Usuario
from app.schemas.digiturno_trazabilidad import (
    TrazabilidadPacientesOut,
    TrazabilidadResumenOut,
)
from app.utils.timezone import today_bogota
from app.services.digiturno_trazabilidad_service import (
    trazabilidad_pacientes,
    trazabilidad_resumen,
)

router = APIRouter(prefix="/api/admin/digiturno/trazabilidad", tags=["digiturno-trazabilidad"])


def _parse_fechas(fecha_inicio: date | None, fecha_fin: date | None) -> tuple[date, date]:
    today = today_bogota()
    ini = fecha_inicio or today
    fin = fecha_fin or today
    if fin < ini:
        raise HTTPException(status_code=400, detail="fecha_fin debe ser >= fecha_inicio")
    return ini, fin


@router.get("/resumen", response_model=TrazabilidadResumenOut)
def get_trazabilidad_resumen(
    fecha_inicio: date | None = Query(None),
    fecha_fin: date | None = Query(None),
    sede_id: int | None = Query(None, ge=1),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_admin),
):
    ini, fin = _parse_fechas(fecha_inicio, fecha_fin)
    return trazabilidad_resumen(db, ini, fin, sede_id)


@router.get("/pacientes", response_model=TrazabilidadPacientesOut)
def get_trazabilidad_pacientes(
    fecha_inicio: date | None = Query(None),
    fecha_fin: date | None = Query(None),
    sede_id: int | None = Query(None, ge=1),
    medico_id: int | None = Query(None, ge=1),
    estado: str = Query("TODOS"),
    search: str | None = Query(None, max_length=120),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=500),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_admin),
):
    ini, fin = _parse_fechas(fecha_inicio, fecha_fin)
    est = estado.upper()
    if est not in ("TODOS", "ATENDIDO_MEDICO", "PENDIENTE_MEDICO"):
        raise HTTPException(status_code=400, detail="estado no válido")
    return trazabilidad_pacientes(
        db,
        fecha_inicio=ini,
        fecha_fin=fin,
        sede_id=sede_id,
        medico_id=medico_id,
        estado=est,
        search=search,
        page=page,
        page_size=page_size,
    )