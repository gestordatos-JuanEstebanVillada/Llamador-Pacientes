from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth.deps import require_admin_panel, require_pantalla
from app.database import get_db
from app.services.pantalla_video_notify import notify_admin_pantalla_video_status
from app.models.entities import Usuario
from app.schemas.pantalla_video import (
    PantallaVideoAdminOut,
    PantallaVideoConfigOut,
    PantallaVideoGlobalIn,
    PantallaVideoPantallaIn,
    PantallaVideoYoutubeIn,
)
from app.services import pantalla_video_service as pvs
from app.utils.timezone import BOGOTA_TZ
from app.websocket.manager import sala_manager
from app.websocket.pantalla_video_hub import pantalla_video_hub
from datetime import datetime

public_router = APIRouter(prefix="/api/pantalla", tags=["pantalla-video"])
admin_router = APIRouter(prefix="/api/admin/llamador/video", tags=["pantalla-video-admin"])
admin_v2_router = APIRouter(prefix="/api/admin/pantalla-video", tags=["pantalla-video-admin"])

def _iso_now() -> str:
    return datetime.now(BOGOTA_TZ).isoformat(timespec="seconds")


def _presence_map() -> dict:
    return pantalla_video_hub.all_presence()


def _video_ws_message(
    config: dict,
    *,
    scope: str,
    target_usuario_id: int | None = None,
) -> dict:
    return {
        "type": "VIDEO_CONFIG_UPDATED",
        "data": config,
        "scope": scope,
        "target_usuario_id": target_usuario_id,
    }


async def _broadcast_global_video(config: dict) -> None:
    skip = pvs.usuario_ids_with_override()
    msg = _video_ws_message(config, scope="global")
    await sala_manager.broadcast_all_live_screens(msg, skip_usuario_ids=skip)


async def _broadcast_all_screens_force(config: dict) -> None:
    msg = _video_ws_message(config, scope="global")
    await sala_manager.broadcast_all_live_screens(msg)


async def _send_user_video(usuario_id: int, config: dict) -> None:
    msg = _video_ws_message(config, scope="user", target_usuario_id=usuario_id)
    await sala_manager.send_to_pantalla_usuario(usuario_id, msg)


def _ensure_pantalla_user(db: Session, usuario_id: int) -> Usuario:
    user = db.query(Usuario).filter(Usuario.id == usuario_id, Usuario.activo == 1).first()
    if not user or not pvs.is_pantalla_rol(user.rol):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pantalla no encontrada")
    return user


@public_router.get("/video-config", response_model=PantallaVideoConfigOut)
def get_video_config():
    pvs.ensure_storage_dirs()
    return pvs.get_public_config()


@public_router.get("/video-config/me", response_model=PantallaVideoConfigOut)
def get_video_config_me(user: Usuario = Depends(require_pantalla)):
    return pvs.get_effective_public_config(user.id)


@admin_v2_router.get("", response_model=PantallaVideoAdminOut)
def get_pantalla_video_admin(
    _user: Usuario = Depends(require_admin_panel),
    db: Session = Depends(get_db),
):
    for u in pvs.list_pantalla_usuarios(db):
        pantalla_video_hub.upsert_offline_user(u.id, u.username, u.rol)
    for meta in sala_manager.iter_live_pantalla_meta():
        if meta.usuario_id and meta.username:
            pantalla_video_hub.mark_online(
                meta.usuario_id,
                username=meta.username,
                rol="PANTALLA",
                sede_id=meta.sede_id,
                sede_nombre=meta.sede_nombre,
                sala_id=meta.sala_id,
                sala_nombre=meta.sala_nombre,
                modo_pantalla=meta.modo_pantalla,
                ultima_conexion=_iso_now(),
            )
    return pvs.build_admin_snapshot(db, live_presence=_presence_map())


@admin_v2_router.put("/global", response_model=PantallaVideoConfigOut)
async def put_pantalla_video_global(
    body: PantallaVideoGlobalIn,
    user: Usuario = Depends(require_admin_panel),
):
    by = user.username
    if body.limpiar_personalizados:
        if body.use_default:
            config = pvs.apply_global_to_all(youtube_url=None, use_default=True, updated_by=by)
        else:
            config = pvs.apply_global_to_all(
                youtube_url=body.url or "",
                use_default=False,
                updated_by=by,
            )
        await _broadcast_all_screens_force(config)
    elif body.use_default:
        config = pvs.save_global_default(updated_by=by)
        await _broadcast_global_video(config)
    else:
        config = pvs.save_global_youtube(body.url or "", updated_by=by)
        await _broadcast_global_video(config)
    await notify_admin_pantalla_video_status()
    await pantalla_video_hub.notify_config_updated({"default_video": config, "scope": "global"})
    return config


@admin_v2_router.put("/pantallas/{usuario_id}", response_model=PantallaVideoConfigOut)
async def put_pantalla_video_pantalla(
    usuario_id: int,
    body: PantallaVideoPantallaIn,
    admin: Usuario = Depends(require_admin_panel),
    db: Session = Depends(get_db),
):
    target = _ensure_pantalla_user(db, usuario_id)
    by = admin.username
    if body.inherit_global:
        config = pvs.clear_pantalla_override(usuario_id)
    elif body.use_default:
        config = pvs.save_pantalla_default_override(usuario_id, target.username, updated_by=by)
    else:
        config = pvs.save_pantalla_youtube(
            usuario_id,
            target.username,
            body.url or "",
            updated_by=by,
        )
    await _send_user_video(usuario_id, config)
    await notify_admin_pantalla_video_status()
    await pantalla_video_hub.notify_config_updated(
        {"usuario_id": usuario_id, "video_efectivo": config, "scope": "user"},
    )
    return config


@admin_v2_router.delete("/pantallas/{usuario_id}", response_model=PantallaVideoConfigOut)
async def delete_pantalla_video_override(
    usuario_id: int,
    _admin: Usuario = Depends(require_admin_panel),
    db: Session = Depends(get_db),
):
    _ensure_pantalla_user(db, usuario_id)
    config = pvs.clear_pantalla_override(usuario_id)
    await _send_user_video(usuario_id, config)
    await notify_admin_pantalla_video_status()
    await pantalla_video_hub.notify_config_updated(
        {"usuario_id": usuario_id, "video_efectivo": config, "scope": "user"},
    )
    return config


@admin_router.post("/youtube", response_model=PantallaVideoConfigOut)
async def set_pantalla_youtube(
    body: PantallaVideoYoutubeIn,
    user: Usuario = Depends(require_admin_panel),
):
    config = pvs.save_global_youtube(body.url, updated_by=user.username)
    await _broadcast_global_video(config)
    await notify_admin_pantalla_video_status()
    return config


@admin_router.post("/default", response_model=PantallaVideoConfigOut)
async def restore_pantalla_default(user: Usuario = Depends(require_admin_panel)):
    config = pvs.save_global_default(updated_by=user.username)
    await _broadcast_global_video(config)
    await notify_admin_pantalla_video_status()
    return config