"""Broadcast WebSocket de estado de ventanillas (ocupada / libre)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.entities import DigiturnoVentanilla, Sala, Usuario
from app.services import digiturno_service as svc
from app.services.audit_service import now_bogota
from app.websocket.manager import sala_manager


def ventanilla_estado_ws_payload(
    db: Session,
    vent: DigiturnoVentanilla,
) -> dict:
    sede_id = db.query(Sala.sede_id).filter(Sala.id == vent.sala_id).scalar()
    usuario: Usuario | None = None
    if vent.usuario_actual_id:
        usuario = db.get(Usuario, vent.usuario_actual_id)
    username = (usuario.username or "").strip() if usuario else None
    rol = (usuario.rol or "").strip() if usuario else None
    ocupada = vent.usuario_actual_id is not None
    return {
        "type": "ventanillas_actualizadas",
        "sede_id": int(sede_id) if sede_id is not None else None,
        "sala_id": vent.sala_id,
        "ventanilla_id": vent.id,
        "ventanilla_numero": vent.numero,
        "ocupada": ocupada,
        "usuario_username": username,
        "usuario_rol": rol,
        "usuario_id": vent.usuario_actual_id,
        "updated_at": now_bogota().isoformat(timespec="seconds"),
    }


async def notify_ventanilla_estado(db: Session, vent: DigiturnoVentanilla) -> None:
    payload = ventanilla_estado_ws_payload(db, vent)
    await sala_manager.send_digiturno_sala(vent.sala_id, payload)


async def notify_ventanilla_config_por_ids(db: Session, ventanilla_ids: list[int]) -> None:
    if not ventanilla_ids:
        return
    rows = (
        db.query(DigiturnoVentanilla)
        .filter(DigiturnoVentanilla.id.in_(ventanilla_ids))
        .all()
    )
    for vent in rows:
        sede_id = db.query(Sala.sede_id).filter(Sala.id == vent.sala_id).scalar()
        payload = svc.ventanilla_config_ws_payload(vent, sede_id=int(sede_id) if sede_id else None)
        await sala_manager.send_digiturno_sala(vent.sala_id, payload)


async def notify_ventanillas_por_ids(db: Session, ventanilla_ids: list[int]) -> None:
    if not ventanilla_ids:
        return
    rows = (
        db.query(DigiturnoVentanilla)
        .filter(DigiturnoVentanilla.id.in_(ventanilla_ids))
        .all()
    )
    for vent in rows:
        await notify_ventanilla_estado(db, vent)


async def notify_tras_liberar_usuario(db: Session, liberadas: list[tuple[int, int]]) -> None:
    """liberadas: (ventanilla_id, sala_id)"""
    ids = [vid for vid, _ in liberadas]
    await notify_ventanillas_por_ids(db, ids)


async def release_user_ventanillas_presence(user_id: int) -> None:
    from app.database import SessionLocal
    from app.services.digiturno_operador_sesion_service import finalizar_sesion_operativa
    from app.websocket.monitoreo_hub import notify_monitoreo_actualizado

    db = SessionLocal()
    try:
        finalizar_sesion_operativa(db, user_id, motivo="presencia_expirada")
        db.commit()
        liberadas = svc.liberar_todos_puestos_usuario(db, user_id)
        if liberadas:
            await notify_tras_liberar_usuario(db, liberadas)
        try:
            await notify_monitoreo_actualizado()
        except Exception:
            pass
    finally:
        db.close()