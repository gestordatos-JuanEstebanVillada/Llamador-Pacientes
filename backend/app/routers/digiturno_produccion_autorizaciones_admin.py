"""Producción Autorizaciones — analítica admin."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.auth.deps import require_admin_panel
from app.database import get_db
from app.schemas.digiturno_produccion_aut import (
    ProduccionAutLetrasBody,
    ProduccionAutLetrasOut,
    ProduccionAutorizacionesOut,
    ProduccionAutParametrosBody,
)
from app.services import digiturno_produccion_autorizaciones_service as svc
from app.utils.timezone import today_bogota

router = APIRouter(
    prefix="/api/admin/digiturno/produccion-autorizaciones",
    tags=["digiturno-produccion-autorizaciones"],
)


@router.get("", response_model=ProduccionAutorizacionesOut)
def get_produccion_autorizaciones(
    fecha_inicio: date | None = Query(None),
    fecha_fin: date | None = Query(None),
    mes_analisis: str | None = Query(None, pattern=r"^\d{4}-\d{2}$"),
    usuario_id: int | None = Query(None, ge=1),
    db: Session = Depends(get_db),
    _: object = Depends(require_admin_panel),
):
    today = today_bogota()
    ini = fecha_inicio or date(today.year, today.month, 1)
    fin = fecha_fin or today
    if fin < ini:
        raise HTTPException(status_code=400, detail="fecha_fin debe ser >= fecha_inicio")
    data = svc.produccion_autorizaciones(db, ini, fin, usuario_id, mes_analisis=mes_analisis)
    return ProduccionAutorizacionesOut(**data)


@router.put("/letras", response_model=ProduccionAutLetrasOut)
def put_produccion_aut_letras(
    body: ProduccionAutLetrasBody,
    db: Session = Depends(get_db),
    _: object = Depends(require_admin_panel),
):
    try:
        catalogo = svc.save_letras_produccion_aut(db, body.letras_activas)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return ProduccionAutLetrasOut(catalogo_letras=catalogo)


@router.put("/parametros")
def put_produccion_aut_parametros(
    body: ProduccionAutParametrosBody,
    db: Session = Depends(get_db),
    _: object = Depends(require_admin_panel),
):
    payload = body.model_dump(exclude_none=True, exclude={"anio_mes", "usuario_id", "reset_overrides"})
    merged = svc.save_config_parametros(
        db,
        anio_mes=body.anio_mes,
        usuario_id=body.usuario_id,
        reset_overrides=body.reset_overrides,
        payload=payload if not body.reset_overrides else {},
    )
    return {"ok": True, "config": merged}