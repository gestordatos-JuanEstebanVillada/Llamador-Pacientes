"""Resolución de pantallas TV y cambio de modo de visualización."""

from __future__ import annotations

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.entities import Pantalla, Usuario
from app.websocket.manager import sala_manager

_VALID_MODOS = frozenset({"LLAMADOR", "DIGITURNO", "AMBOS"})


def normalize_modo(modo: str) -> str:
    m = (modo or "").strip().upper()
    if m not in _VALID_MODOS:
        raise ValueError("Modo de visualización inválido")
    return m


def resolve_pantallas_by_identificador(db: Session, identificador: str) -> list[Pantalla]:
    raw = (identificador or "").strip()
    if not raw:
        return []
    if raw.isdigit():
        n = int(raw)
        by_id = db.query(Pantalla).filter(Pantalla.id == n, Pantalla.activo == 1).all()
        if by_id:
            return by_id
        return (
            db.query(Pantalla)
            .filter(Pantalla.sala_id == n, Pantalla.activo == 1)
            .order_by(Pantalla.id.asc())
            .all()
        )
    return (
        db.query(Pantalla)
        .filter(func.upper(Pantalla.codigo) == raw.upper(), Pantalla.activo == 1)
        .all()
    )


def assert_pantalla_modo_access(user: Usuario, pantallas: list[Pantalla], identificador: str) -> None:
    if user.rol in ("ADMIN", "GESTOR"):
        return
    if user.rol != "PANTALLA":
        raise PermissionError("Acceso denegado")
    uname = (user.username or "").upper()
    for pantalla in pantallas:
        if uname == (pantalla.codigo or "").upper():
            return
    raw = (identificador or "").strip()
    if raw.isdigit():
        sala_id = int(raw)
        if any(p.sala_id == sala_id for p in pantallas):
            return
    raise PermissionError("No puede cambiar el modo de esta pantalla")


async def apply_modo_visualizacion(
    db: Session,
    identificador: str,
    modo: str,
    user: Usuario,
) -> Pantalla:
    modo_norm = normalize_modo(modo)
    pantallas = resolve_pantallas_by_identificador(db, identificador)
    if not pantallas:
        raise LookupError("Pantalla no encontrada")
    assert_pantalla_modo_access(user, pantallas, identificador)
    for pantalla in pantallas:
        pantalla.modo_visualizacion = modo_norm
    db.commit()
    primary = pantallas[0]
    db.refresh(primary)
    sala_id = primary.sala_id
    payload = {
        "type": "pantalla_modo_actualizado",
        "codigo": primary.codigo,
        "sala_id": sala_id,
        "modo_visualizacion": modo_norm,
    }
    await sala_manager.send_to_screens(sala_id, payload)
    await sala_manager.send_digiturno_sala(sala_id, payload)
    return primary