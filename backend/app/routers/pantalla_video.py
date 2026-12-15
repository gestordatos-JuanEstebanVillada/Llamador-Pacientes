from fastapi import APIRouter, Depends

from app.auth.deps import require_admin
from app.schemas.pantalla_video import PantallaVideoConfigOut, PantallaVideoYoutubeIn
from app.services import pantalla_video_service as pvs
from app.websocket.manager import sala_manager

public_router = APIRouter(prefix="/api/pantalla", tags=["pantalla-video"])
admin_router = APIRouter(prefix="/api/admin/llamador/video", tags=["pantalla-video-admin"])


async def _broadcast_video_config(config: dict) -> None:
    await sala_manager.broadcast_all_live_screens(
        {"type": "VIDEO_CONFIG_UPDATED", "data": config},
    )


@public_router.get("/video-config", response_model=PantallaVideoConfigOut)
def get_video_config():
    pvs.ensure_storage_dirs()
    return pvs.get_public_config()


@admin_router.post("/youtube", response_model=PantallaVideoConfigOut)
async def set_pantalla_youtube(
    body: PantallaVideoYoutubeIn,
    _=Depends(require_admin),
):
    config = pvs.save_youtube_url(body.url)
    await _broadcast_video_config(config)
    return config


@admin_router.post("/default", response_model=PantallaVideoConfigOut)
async def restore_pantalla_default(_=Depends(require_admin)):
    config = pvs.restore_default_video()
    await _broadcast_video_config(config)
    return config