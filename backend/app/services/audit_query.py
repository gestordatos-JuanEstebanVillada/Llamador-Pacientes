import math
from datetime import date, datetime, time
from typing import Literal

from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.models.entities import Auditoria

AuditContext = Literal["LLAMADOR", "DIGITURNO"]

LLAMADOR_ROLES = frozenset({"ADMIN", "GESTOR", "MEDICO", "PANTALLA"})
DIGITURNO_ROLES_ALL = frozenset(
    {"ADMIN", "GESTOR", "PANTALLA", "RECEPCION", "FACTURACION", "AUTORIZACIONES"}
)
DIGITURNO_EXCLUSIVE_ROLES = frozenset({"RECEPCION", "FACTURACION", "AUTORIZACIONES"})
DIGITURNO_SHARED_ROLES = frozenset({"ADMIN", "GESTOR", "PANTALLA"})


def bogota_day_bounds(day: date) -> tuple[datetime, datetime]:
    start = datetime.combine(day, time.min)
    end = datetime.combine(day, time.max)
    return start, end


def _apply_context_filter(q, contexto: AuditContext):
    if contexto == "LLAMADOR":
        # Solo ecosistema Llamador: sin RECEPCION/FACTURACION ni módulo DIGITURNO.
        return q.filter(
            Auditoria.rol_usuario.in_(tuple(LLAMADOR_ROLES)),
            Auditoria.modulo != "DIGITURNO",
        )
    # DIGITURNO: RECEPCION/FACTURACION (todo) o roles compartidos solo con MODULO DIGITURNO.
    return q.filter(
        or_(
            Auditoria.rol_usuario.in_(tuple(DIGITURNO_EXCLUSIVE_ROLES)),
            and_(
                Auditoria.rol_usuario.in_(tuple(DIGITURNO_SHARED_ROLES)),
                Auditoria.modulo == "DIGITURNO",
            ),
        )
    )


def roles_for_context(contexto: AuditContext) -> frozenset[str]:
    if contexto == "DIGITURNO":
        return DIGITURNO_ROLES_ALL
    return LLAMADOR_ROLES


def list_auditoria(
    db: Session,
    *,
    contexto: AuditContext = "LLAMADOR",
    rol: str | None = None,
    usuario_id: int | None = None,
    fecha_inicio: date | None = None,
    fecha_fin: date | None = None,
    page: int = 1,
    limit: int = 25,
) -> dict:
    q = db.query(Auditoria)
    q = _apply_context_filter(q, contexto)
    if rol:
        q = q.filter(Auditoria.rol_usuario == rol.upper())
    if usuario_id is not None:
        q = q.filter(Auditoria.usuario_id == usuario_id)
    if fecha_inicio:
        start, _ = bogota_day_bounds(fecha_inicio)
        q = q.filter(Auditoria.fecha >= start)
    if fecha_fin:
        _, end = bogota_day_bounds(fecha_fin)
        q = q.filter(Auditoria.fecha <= end)

    total_records = q.count()
    total_pages = max(1, math.ceil(total_records / limit)) if limit > 0 else 1
    page = max(1, min(page, total_pages))
    offset = (page - 1) * limit

    rows = (
        q.order_by(Auditoria.fecha.desc(), Auditoria.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    return {
        "data": rows,
        "total_records": total_records,
        "current_page": page,
        "total_pages": total_pages,
    }