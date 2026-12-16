import asyncio
import json
import logging

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session
from app.auth.security import decode_access_token
from app.config import get_settings
from app.database import SessionLocal
from app.models.entities import Sala, Usuario
from app.services.call_service import (
    call_to_ws_payload,
    get_current_call_for_sala,
    obtener_ultimos_llamados_medicos_sala_ws,
)
from app.websocket.admin_presence_manager import admin_presence_manager
from app.websocket.manager import sala_manager
from app.websocket.ws_utils import ClientDisconnected, ws_is_connected, ws_safe_send

router = APIRouter(tags=["websocket"])
settings = get_settings()
logger = logging.getLogger(__name__)

_WS_GONE = (WebSocketDisconnect, ClientDisconnected, ConnectionError, RuntimeError)


def _user_from_ws_token(token: str, db: Session) -> Usuario | None:
    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        return None
    return (
        db.query(Usuario)
        .filter(Usuario.username == payload["sub"], Usuario.activo == 1)
        .first()
    )


def _authenticate_screen_token(token: str, db: Session) -> Usuario | None:
    user = _user_from_ws_token(token, db)
    if not user or user.rol not in ("PANTALLA", "ADMIN"):
        return None
    return user


def _authenticate_medico_token(token: str, db: Session) -> Usuario | None:
    user = _user_from_ws_token(token, db)
    if not user or user.rol not in ("MEDICO", "ADMIN"):
        return None
    return user


def _authenticate_digiturno_operativo_token(token: str, db: Session) -> Usuario | None:
    user = _user_from_ws_token(token, db)
    if not user or user.rol not in (
        "FACTURACION",
        "AUTORIZACIONES",
        "RECEPCION",
        "ADMIN",
        "GESTOR",
        "PANTALLA",
    ):
        return None
    return user


def _authenticate_admin_panel_token(token: str, db: Session) -> Usuario | None:
    user = _user_from_ws_token(token, db)
    if not user or user.rol not in ("ADMIN", "GESTOR"):
        return None
    return user


async def _safe_broadcast_screen_status(sala_id: int) -> None:
    try:
        await sala_manager.broadcast_screen_status(sala_id)
    except _WS_GONE:
        pass
    except Exception:
        logger.debug("broadcast_screen_status sala_id=%s", sala_id, exc_info=True)


@router.websocket("/ws/salas/{sala_id}")
async def sala_websocket(
    websocket: WebSocket,
    sala_id: int,
    token: str = Query(..., description="JWT de usuario con rol PANTALLA"),
):
    db: Session = SessionLocal()
    sede_id: int | None = None
    current_payload: dict = {"type": "idle"}
    try:
        user = _authenticate_screen_token(token, db)
        if not user:
            await websocket.close(code=4401)
            return

        sala = db.query(Sala).filter(Sala.id == sala_id, Sala.activo == 1).first()
        if not sala:
            await websocket.close(code=4404)
            return

        sede_id = sala.sede_id
        llamados_medicos = obtener_ultimos_llamados_medicos_sala_ws(db, sala_id, limit=30)
        current = get_current_call_for_sala(db, sala_id)
        if current:
            current_payload = {
                **call_to_ws_payload(current),
                "play_audio": False,
                "llamados_medicos": llamados_medicos,
            }
        else:
            current_payload = {"type": "idle", "llamados_medicos": llamados_medicos}
    finally:
        db.close()

    joined = False
    ping_task: asyncio.Task | None = None
    try:
        await sala_manager.connect(
            sala_id,
            websocket,
            role="PANTALLA",
            sede_id=sede_id,
        )
        joined = True

        await _safe_broadcast_screen_status(sala_id)

        if not await ws_safe_send(websocket, json.dumps(current_payload, default=str)):
            return

        ping_task = asyncio.create_task(_ping_loop(websocket, settings.ws_ping_interval))

        while ws_is_connected(websocket):
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                sala_manager.touch_screen(websocket)
                if not await ws_safe_send(websocket, json.dumps({"type": "pong"})):
                    break
            else:
                try:
                    parsed = json.loads(msg)
                except json.JSONDecodeError:
                    continue
                if isinstance(parsed, dict) and parsed.get("type") == "ping":
                    sala_manager.touch_screen(websocket)
                    if not await ws_safe_send(websocket, json.dumps({"type": "pong"})):
                        break
    except WebSocketDisconnect:
        pass
    except _WS_GONE:
        pass
    except Exception:
        logger.debug("sala_websocket sala_id=%s", sala_id, exc_info=True)
    finally:
        if ping_task is not None:
            ping_task.cancel()
        if joined:
            try:
                was_screen = await sala_manager.disconnect(sala_id, websocket)
                if was_screen:
                    await _safe_broadcast_screen_status(sala_id)
            except Exception:
                logger.debug("sala_websocket cleanup sala_id=%s", sala_id, exc_info=True)


@router.websocket("/ws/digiturno/salas/{sala_id}")
async def digiturno_sala_websocket(
    websocket: WebSocket,
    sala_id: int,
    token: str = Query(..., description="JWT operativo Digiturno (FACTURACION, RECEPCION, etc.)"),
):
    db: Session = SessionLocal()
    sede_id: int | None = None
    try:
        user = _authenticate_digiturno_operativo_token(token, db)
        if not user:
            await websocket.close(code=4401)
            return

        sala = db.query(Sala).filter(Sala.id == sala_id, Sala.activo == 1).first()
        if not sala:
            await websocket.close(code=4404)
            return

        sede_id = sala.sede_id
    finally:
        db.close()

    joined = False
    ping_task: asyncio.Task | None = None
    try:
        await sala_manager.connect(
            sala_id,
            websocket,
            role="OPERATIVO",
            sede_id=sede_id,
        )
        joined = True

        if not await ws_safe_send(
            websocket,
            json.dumps({"type": "digiturno_ws_ready", "sala_id": sala_id}, default=str),
        ):
            return

        ping_task = asyncio.create_task(_ping_loop(websocket, settings.ws_ping_interval))

        while ws_is_connected(websocket):
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                if not await ws_safe_send(websocket, json.dumps({"type": "pong"})):
                    break
            else:
                try:
                    parsed = json.loads(msg)
                except json.JSONDecodeError:
                    continue
                if isinstance(parsed, dict) and parsed.get("type") == "ping":
                    if not await ws_safe_send(websocket, json.dumps({"type": "pong"})):
                        break
    except WebSocketDisconnect:
        pass
    except _WS_GONE:
        pass
    finally:
        if ping_task is not None:
            ping_task.cancel()
        if joined:
            try:
                await sala_manager.disconnect(sala_id, websocket)
            except Exception:
                pass


@router.websocket("/ws/medicos/salas/{sala_id}")
async def medico_sala_websocket(
    websocket: WebSocket,
    sala_id: int,
    token: str = Query(..., description="JWT de usuario con rol MEDICO"),
):
    db: Session = SessionLocal()
    sede_id: int | None = None
    try:
        user = _authenticate_medico_token(token, db)
        if not user:
            await websocket.close(code=4401)
            return

        sala = db.query(Sala).filter(Sala.id == sala_id, Sala.activo == 1).first()
        if not sala:
            await websocket.close(code=4404)
            return

        sede_id = sala.sede_id
    finally:
        db.close()

    joined = False
    ping_task: asyncio.Task | None = None
    try:
        await sala_manager.connect(
            sala_id,
            websocket,
            role="MEDICO",
            sede_id=sede_id,
        )
        joined = True

        active = await sala_manager.active_screen_count(sala_id)
        if not await ws_safe_send(
            websocket,
            json.dumps(sala_manager.screen_status_payload(sala_id, active), default=str),
        ):
            return

        ping_task = asyncio.create_task(_ping_loop(websocket, settings.ws_ping_interval))

        while ws_is_connected(websocket):
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                if not await ws_safe_send(websocket, json.dumps({"type": "pong"})):
                    break
            else:
                try:
                    parsed = json.loads(msg)
                except json.JSONDecodeError:
                    continue
                if isinstance(parsed, dict) and parsed.get("type") == "ping":
                    if not await ws_safe_send(websocket, json.dumps({"type": "pong"})):
                        break
    except WebSocketDisconnect:
        pass
    except _WS_GONE:
        pass
    finally:
        if ping_task is not None:
            ping_task.cancel()
        if joined:
            try:
                await sala_manager.disconnect(sala_id, websocket)
            except Exception:
                pass


@router.websocket("/ws/admin/ocupacion")
async def admin_ocupacion_websocket(
    websocket: WebSocket,
    token: str = Query(..., description="JWT de usuario ADMIN o GESTOR"),
):
    db: Session = SessionLocal()
    try:
        user = _authenticate_admin_panel_token(token, db)
        if not user:
            await websocket.close(code=4401)
            return
    finally:
        db.close()

    joined = False
    ping_task: asyncio.Task | None = None
    try:
        await admin_presence_manager.connect(websocket)
        joined = True
        ping_task = asyncio.create_task(_ping_loop(websocket, settings.ws_ping_interval))
        while ws_is_connected(websocket):
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                if not await ws_safe_send(websocket, json.dumps({"type": "pong"})):
                    break
    except WebSocketDisconnect:
        pass
    except _WS_GONE:
        pass
    finally:
        if ping_task is not None:
            ping_task.cancel()
        if joined:
            try:
                await admin_presence_manager.disconnect(websocket)
            except Exception:
                pass


async def _ping_loop(websocket: WebSocket, interval: int) -> None:
    try:
        while True:
            await asyncio.sleep(interval)
            if not ws_is_connected(websocket):
                return
            if not await ws_safe_send(websocket, json.dumps({"type": "ping"})):
                return
    except asyncio.CancelledError:
        return
    except _WS_GONE:
        return
    except Exception:
        return