import logging
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.auth.deps import require_admin_panel
from app.database import get_db
from app.models.entities import Usuario
from app.schemas.digiturno_trazabilidad import (
    TrazabilidadPacientesOut,
    TrazabilidadPacientesPorCedulaOut,
    TrazabilidadResumenOut,
)
from app.utils.timezone import today_bogota
from app.services.digiturno_trazabilidad_service import (
    trazabilidad_pacientes,
    trazabilidad_pacientes_por_cedula,
    trazabilidad_resumen,
)

router = APIRouter(prefix="/api/admin/digiturno/trazabilidad", tags=["digiturno-trazabilidad"])
logger = logging.getLogger(__name__)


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
    refresh: bool = Query(False, description="Invalidar caché de 30s y recargar"),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_admin_panel),
):
    ini, fin = _parse_fechas(fecha_inicio, fecha_fin)
    try:
        return trazabilidad_resumen(db, ini, fin, sede_id, force_refresh=refresh)
    except HTTPException:
        raise
    except Exception:
        logger.exception("GET trazabilidad/resumen")
        db.rollback()
        raise HTTPException(status_code=500, detail="Error al cargar resumen de trazabilidad")


@router.get("/pacientes/por-cedula", response_model=TrazabilidadPacientesPorCedulaOut)
def get_trazabilidad_pacientes_por_cedula(
    cedula: str = Query(..., min_length=1, max_length=30),
    fecha_inicio: date | None = Query(None),
    fecha_fin: date | None = Query(None),
    sede_id: int | None = Query(None, ge=1),
    medico_id: int | None = Query(None, ge=1),
    estado: str = Query("TODOS"),
    refresh: bool = Query(False),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_admin_panel),
):
    ini, fin = _parse_fechas(fecha_inicio, fecha_fin)
    est = estado.upper()
    if est not in ("TODOS", "ATENDIDO_MEDICO", "PENDIENTE_MEDICO"):
        raise HTTPException(status_code=400, detail="estado no válido")
    try:
        data = trazabilidad_pacientes_por_cedula(
            db,
            fecha_inicio=ini,
            fecha_fin=fin,
            sede_id=sede_id,
            medico_id=medico_id,
            estado=est,
            cedula=cedula.strip(),
            force_refresh=refresh,
        )
        return {"data": data}
    except HTTPException:
        raise
    except Exception:
        logger.exception("GET trazabilidad/pacientes/por-cedula cedula=%s", cedula[:8])
        db.rollback()
        return {"data": []}


@router.get("/pacientes", response_model=TrazabilidadPacientesOut)
def get_trazabilidad_pacientes(
    fecha_inicio: date | None = Query(None),
    fecha_fin: date | None = Query(None),
    sede_id: int | None = Query(None, ge=1),
    medico_id: int | None = Query(None, ge=1),
    estado: str = Query("TODOS"),
    search: str | None = Query(None, max_length=120),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=5000),
    sincronizar_nombres: bool = Query(False),
    refresh: bool = Query(False),
    lista_completa: bool = Query(False, description="Devuelve todo el período desde caché"),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_admin_panel),
):
    ini, fin = _parse_fechas(fecha_inicio, fecha_fin)
    est = estado.upper()
    if est not in ("TODOS", "ATENDIDO_MEDICO", "PENDIENTE_MEDICO"):
        raise HTTPException(status_code=400, detail="estado no válido")
    try:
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
            sincronizar_nombres=sincronizar_nombres,
            force_refresh=refresh or sincronizar_nombres,
            lista_completa=lista_completa,
        )
    except HTTPException:
        raise
    except Exception:
        logger.exception("GET trazabilidad/pacientes page=%s", page)
        db.rollback()
        raise HTTPException(status_code=500, detail="Error al cargar trazabilidad de pacientes")