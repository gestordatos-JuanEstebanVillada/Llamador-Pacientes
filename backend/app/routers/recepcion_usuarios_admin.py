from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.auth.deps import require_admin
from app.database import get_db
from app.models.entities import Usuario
from app.schemas.recepcion_usuarios_config import (
    RecepcionUsuarioConfigSaveIn,
    RecepcionUsuariosAdminListOut,
    RecepcionUsuarioConfigEntry,
    RecepcionUsuarioAdminRowOut,
)
from app.services import recepcion_usuarios_config_service as ruc_svc
from app.websocket.recepcion_usuarios_hub import recepcion_usuarios_hub

router = APIRouter(prefix="/api/admin/digiturno/recepcion-usuarios", tags=["digiturno-recepcion-usuarios"])


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


@router.get("", response_model=RecepcionUsuariosAdminListOut)
async def get_recepcion_usuarios_admin(
    response: Response,
    db: Session = Depends(get_db),
    admin: Usuario = Depends(require_admin),
):
    _no_store(response)
    data = ruc_svc.list_admin(db)
    return RecepcionUsuariosAdminListOut(**data)


@router.put("/{username}", response_model=RecepcionUsuarioConfigEntry)
async def put_recepcion_usuario_config(
    username: str,
    body: RecepcionUsuarioConfigSaveIn,
    response: Response,
    db: Session = Depends(get_db),
    admin: Usuario = Depends(require_admin),
):
    _no_store(response)
    saved = ruc_svc.save_user_config(
        db,
        username=username,
        body=body.model_dump(),
        actualizado_por=admin.username,
    )
    await recepcion_usuarios_hub.notify_config_updated(username)
    return RecepcionUsuarioConfigEntry(**saved)


@router.delete("/{username}", response_model=RecepcionUsuarioConfigEntry)
async def delete_recepcion_usuario_config(
    username: str,
    response: Response,
    _: Usuario = Depends(require_admin),
):
    _no_store(response)
    saved = ruc_svc.reset_user_config(username, actualizado_por="ADMIN")
    await recepcion_usuarios_hub.notify_config_updated(username)
    return RecepcionUsuarioConfigEntry(**saved)