"""Re-vinculación de operador a ventanilla tras reconexión (sin DDL Oracle)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.entities import DigiturnoVentanilla, Usuario
from app.services import digiturno_service as svc
from app.services.digiturno_operador_sesion_service import (
    debe_preservar_inicio_presencia,
    iniciar_sesion_operativa,
)
from app.services.digiturno_ventanilla_notify import notify_ventanillas_por_ids
from app.websocket.digiturno_ventanilla_presence import digiturno_ventanilla_presence
from app.websocket.monitoreo_hub import notify_monitoreo_actualizado


class ReattachVentanillaError(Exception):
    def __init__(self, code: str, detail: str) -> None:
        self.code = code
        super().__init__(detail)


async def reattach_facturacion_operador(
    db: Session,
    user: Usuario,
    *,
    ventanilla_id: int,
    sede_id: int,
    sala_id: int,
    tab_id: str | None = None,
) -> DigiturnoVentanilla:
    if tab_id:
        digiturno_ventanilla_presence.remember_tab(user.id, tab_id)

    try:
        row = svc.reattach_operador_ventanilla(db, user.id, ventanilla_id)
    except LookupError as exc:
        raise ReattachVentanillaError("not_found", str(exc)) from exc
    except ValueError as exc:
        msg = str(exc)
        if "ventanilla_ocupada_por_otro" in msg:
            raise ReattachVentanillaError("ventanilla_ocupada_por_otro", msg) from exc
        raise ReattachVentanillaError("conflict", msg) from exc

    iniciar_sesion_operativa(
        db,
        user,
        ventanilla_id=row.id,
        sede_id=sede_id,
        sala_id=sala_id,
        nueva_presencia=not debe_preservar_inicio_presencia(user.id),
    )
    db.commit()
    digiturno_ventanilla_presence.touch(user.id)
    await notify_ventanillas_por_ids(db, [row.id])
    try:
        await notify_monitoreo_actualizado()
    except Exception:
        pass
    return row