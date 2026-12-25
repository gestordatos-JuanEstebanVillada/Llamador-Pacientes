"""Sesión / presencia operativa del facturador (memoria + auditoría app, sin DDL Oracle)."""

from __future__ import annotations

from datetime import datetime
from threading import Lock
from typing import Any

from sqlalchemy.orm import Session

from app.models.entities import Usuario
from app.services.audit_service import now_bogota, registrar_auditoria_sync

MODULO = "DIGITURNO"
ACCION_SESION_INICIO = "SESION_OPERADOR_INICIO"
ACCION_SESION_FIN = "SESION_OPERADOR_FIN"

_lock = Lock()
_inicio_presencia_actual: dict[int, datetime] = {}
_ultima_desconexion: dict[int, datetime] = {}
_sesion_meta: dict[int, dict[str, Any]] = {}
_presencia_invalidada: dict[int, bool] = {}


def _fmt_detalles(**parts: Any) -> str:
    return "|".join(f"{k}={v}" for k, v in parts.items() if v is not None and str(v) != "")


def get_inicio_presencia_actual(usuario_id: int) -> datetime | None:
    with _lock:
        return _inicio_presencia_actual.get(int(usuario_id))


def get_inicio_sesion(usuario_id: int) -> datetime | None:
    return get_inicio_presencia_actual(usuario_id)


def get_ultima_desconexion(usuario_id: int) -> datetime | None:
    with _lock:
        return _ultima_desconexion.get(int(usuario_id))


def presencia_debe_reiniciarse(usuario_id: int) -> bool:
    """True tras logout/expiración; False mientras la misma presencia sigue viva (p. ej. F5)."""
    uid = int(usuario_id)
    with _lock:
        if _presencia_invalidada.get(uid):
            return True
        return uid not in _inicio_presencia_actual


def debe_preservar_inicio_presencia(usuario_id: int) -> bool:
    return not presencia_debe_reiniciarse(usuario_id)


def iniciar_sesion_operativa(
    db: Session,
    user: Usuario,
    *,
    ventanilla_id: int,
    sede_id: int | None,
    sala_id: int,
    nueva_presencia: bool = True,
) -> datetime:
    uid = int(user.id)
    with _lock:
        if not nueva_presencia and uid in _inicio_presencia_actual:
            return _inicio_presencia_actual[uid]
    inicio = now_bogota()
    with _lock:
        _inicio_presencia_actual[uid] = inicio
        _presencia_invalidada.pop(uid, None)
        _sesion_meta[uid] = {
            "ventanilla_id": ventanilla_id,
            "sede_id": sede_id,
            "sala_id": sala_id,
        }
    registrar_auditoria_sync(
        db,
        user,
        MODULO,
        ACCION_SESION_INICIO,
        _fmt_detalles(
            ventanilla_id=ventanilla_id,
            sede_id=sede_id,
            sala_id=sala_id,
        ),
    )
    return inicio


def finalizar_sesion_operativa(
    db: Session,
    usuario_id: int,
    *,
    user: Usuario | None = None,
    motivo: str = "desconexion",
) -> datetime | None:
    uid = int(usuario_id)
    fin = now_bogota()
    with _lock:
        meta = dict(_sesion_meta.get(uid) or {})
        _ultima_desconexion[uid] = fin
        _inicio_presencia_actual.pop(uid, None)
        _presencia_invalidada[uid] = True
        _sesion_meta.pop(uid, None)
    if not meta and not user:
        return fin
    registrar_auditoria_sync(
        db,
        user if user and user.id == uid else None,
        MODULO,
        ACCION_SESION_FIN,
        _fmt_detalles(
            ventanilla_id=meta.get("ventanilla_id"),
            sede_id=meta.get("sede_id"),
            sala_id=meta.get("sala_id"),
            motivo=motivo,
        ),
    )
    return fin


def sesion_desde_para_monitoreo(
    usuario_id: int,
    *,
    ventanilla_ids: list[int] | None = None,
) -> datetime | None:
    """Ancla estricta del contador: solo la presencia actual (nunca arrastrar sesiones anteriores)."""
    del ventanilla_ids
    return get_inicio_presencia_actual(usuario_id)