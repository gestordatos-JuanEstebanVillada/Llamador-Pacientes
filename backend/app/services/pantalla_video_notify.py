"""Notificaciones en vivo al panel /admin/pantalla-video."""

from __future__ import annotations

import logging

from app.database import SessionLocal
from app.services import pantalla_video_service as pvs
from app.websocket.manager import sala_manager
from app.websocket.pantalla_video_hub import pantalla_video_hub

logger = logging.getLogger(__name__)


async def notify_admin_pantalla_video_status() -> None:
    try:
        db = SessionLocal()
        try:
            for u in pvs.list_pantalla_usuarios(db):
                pantalla_video_hub.upsert_offline_user(u.id, u.username, u.rol)
            for meta in sala_manager.iter_live_pantalla_meta():
                if meta.usuario_id and meta.username:
                    from datetime import datetime
                    from app.utils.timezone import BOGOTA_TZ

                    pantalla_video_hub.mark_online(
                        meta.usuario_id,
                        username=meta.username,
                        rol="PANTALLA",
                        sede_id=meta.sede_id,
                        sede_nombre=meta.sede_nombre,
                        sala_id=meta.sala_id,
                        sala_nombre=meta.sala_nombre,
                        modo_pantalla=meta.modo_pantalla,
                        ultima_conexion=datetime.now(BOGOTA_TZ).isoformat(timespec="seconds"),
                    )
            snapshot = pvs.build_admin_snapshot(db, live_presence=pantalla_video_hub.all_presence())
        finally:
            db.close()
        await pantalla_video_hub.notify_status(snapshot)
    except Exception:
        logger.debug("notify_admin_pantalla_video_status", exc_info=True)