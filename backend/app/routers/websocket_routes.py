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
from app.websocket.pantalla_video_hub import pantalla_video_hub
from app.utils.timezone import BOGOTA_TZ
from datetime import datetime
from app.models.entities import Sede
from app.services import pantalla_video_service as pvs
from app.services.pantalla_video_notify import notify_admin_pantalla_video_status
from app.websocket.digiturno_ventanilla_presence import digiturno_ventanilla_presence
from app.websocket.recepcion_usuarios_hub import recepcion_usuarios_hub
from app.websocket.monitoreo_hub import monitoreo_hub
from app.websocket.ws_utils import ClientDisconnected, ws_is_connected, ws_safe_send

router = APIRouter(tags=["websocket"])
settings = get_settings()
logger = logging.getLogger(__name__)

_WS_GONE = (WebSocketDisconnect, ClientDisconnected, ConnectionError, RuntimeError)


async def _notify_monitoreo_presencia_operador(user_id: int, *, tab_id: str | None = None) -> None:
    from app.models.entities import DigiturnoVentanilla
    from app.services.digiturno_facturacion_presencia_service import reattach_facturacion_operador

    db: Session = SessionLocal()
    try:
        user = db.get(Usuario, user_id)
        vent = (
            db.query(DigiturnoVentanilla)
            .filter(
                DigiturnoVentanilla.usuario_actual_id == user_id,
                DigiturnoVentanilla.activo == 1,
            )
            .first()
        )
        if user and vent:
            sede_id = db.query(Sala.sede_id).filter(Sala.id == vent.sala_id).scalar()
            if sede_id is not None:
                await reattach_facturacion_operador(
                    db,
                    user,
                    ventanilla_id=vent.id,
                    sede_id=int(sede_id),
                    sala_id=vent.sala_id,
                    tab_id=tab_id,
                )
    except Exception:
        logger.debug("monitoreo presencia ws user_id=%s", user_id, exc_info=True)
    finally:
        db.close()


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


def _authenticate_admin_only_token(token: str, db: Session) -> Usuario | None:
    user = _user_from_ws_token(token, db)
    if not user or user.rol != "ADMIN":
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
        sede_nombre: str | None = None
        if sede_id:
            sede = db.query(Sede).filter(Sede.id == sede_id).first()
            if sede:
                sede_nombre = sede.nombre
        sala_nombre = sala.nombre
        screen_user_id = user.id
        screen_username = user.username
        screen_rol = user.rol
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
            usuario_id=screen_user_id,
            username=screen_username,
            sala_nombre=sala_nombre,
            sede_nombre=sede_nombre,
        )
        joined = True

        pantalla_video_hub.mark_online(
            screen_user_id,
            username=screen_username,
            rol=screen_rol,
            sede_id=sede_id,
            sede_nombre=sede_nombre,
            sala_id=sala_id,
            sala_nombre=sala_nombre,
            modo_pantalla=None,
            ultima_conexion=datetime.now(BOGOTA_TZ).isoformat(timespec="seconds"),
        )
        await notify_admin_pantalla_video_status()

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
                if isinstance(parsed, dict) and parsed.get("type") == "pantalla_video_presence":
                    meta = sala_manager.update_pantalla_presence(
                        websocket,
                        sede_id=parsed.get("sede_id"),
                        sede_nombre=parsed.get("sede_nombre"),
                        sala_nombre=parsed.get("sala_nombre"),
                        modo_pantalla=parsed.get("modo_pantalla"),
                    )
                    if meta and meta.usuario_id and meta.username:
                        pantalla_video_hub.mark_online(
                            meta.usuario_id,
                            username=meta.username,
                            rol=screen_rol,
                            sede_id=meta.sede_id,
                            sede_nombre=meta.sede_nombre,
                            sala_id=meta.sala_id,
                            sala_nombre=meta.sala_nombre,
                            modo_pantalla=meta.modo_pantalla,
                            ultima_conexion=datetime.now(BOGOTA_TZ).isoformat(timespec="seconds"),
                        )
                        await notify_admin_pantalla_video_status()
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
                uid = sala_manager.find_disconnect_usuario_id(websocket)
                was_screen = await sala_manager.disconnect(sala_id, websocket)
                if uid:
                    pantalla_video_hub.mark_offline(uid)
                    await notify_admin_pantalla_video_status()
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
    operativo_user_id: int | None = None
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
        operativo_user_id = user.id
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
            usuario_id=operativo_user_id,
        )
        joined = True
        if operativo_user_id is not None:
            digiturno_ventanilla_presence.register_connection(operativo_user_id)
            asyncio.create_task(_notify_monitoreo_presencia_operador(operativo_user_id))

        if not await ws_safe_send(
            websocket,
            json.dumps({"type": "digiturno_ws_ready", "sala_id": sala_id}, default=str),
        ):
            return

        ping_task = asyncio.create_task(_ping_loop(websocket, settings.ws_ping_interval))

        while ws_is_connected(websocket):
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                if operativo_user_id is not None:
                    digiturno_ventanilla_presence.touch(operativo_user_id)
                if not await ws_safe_send(websocket, json.dumps({"type": "pong"})):
                    break
            else:
                try:
                    parsed = json.loads(msg)
                except json.JSONDecodeError:
                    continue
                if isinstance(parsed, dict) and parsed.get("type") == "ping":
                    if operativo_user_id is not None:
                        digiturno_ventanilla_presence.touch(operativo_user_id)
                    if not await ws_safe_send(websocket, json.dumps({"type": "pong"})):
                        break
                if (
                    isinstance(parsed, dict)
                    and parsed.get("type") == "ventanilla_presence_ping"
                    and operativo_user_id is not None
                ):
                    tab_ping = parsed.get("tab_id")
                    if isinstance(tab_ping, str) and tab_ping.strip():
                        digiturno_ventanilla_presence.remember_tab(
                            operativo_user_id, tab_ping.strip()
                        )
                    digiturno_ventanilla_presence.touch(operativo_user_id)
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
            if operativo_user_id is not None:
                digiturno_ventanilla_presence.unregister_connection(operativo_user_id)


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


@router.websocket("/ws/admin/pantalla-video")
async def admin_pantalla_video_websocket(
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
        await pantalla_video_hub.connect_admin(websocket)
        joined = True
        db2 = SessionLocal()
        try:
            for u in pvs.list_pantalla_usuarios(db2):
                pantalla_video_hub.upsert_offline_user(u.id, u.username, u.rol)
            snapshot = pvs.build_admin_snapshot(db2, live_presence=pantalla_video_hub.all_presence())
        finally:
            db2.close()
        await ws_safe_send(
            websocket,
            json.dumps({"type": "pantalla_video_status", "data": snapshot}, default=str),
        )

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
                await pantalla_video_hub.disconnect_admin(websocket)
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


@router.websocket("/ws/digiturno/recepcion-config")
async def recepcion_config_websocket(
    websocket: WebSocket,
    token: str = Query(..., description="JWT RECEPCION / ADMIN"),
):
    db: Session = SessionLocal()
    username: str | None = None
    try:
        user = _authenticate_digiturno_operativo_token(token, db)
        if not user or (user.rol or "").strip().upper() not in ("RECEPCION", "ADMIN"):
            await websocket.close(code=4401)
            return
        username = user.username
    finally:
        db.close()

    await websocket.accept()
    if username:
        await recepcion_usuarios_hub.connect(username, websocket)
    ping_task: asyncio.Task | None = None
    try:
        if not await ws_safe_send(
            websocket,
            json.dumps({"type": "recepcion_config_ready"}, default=str),
        ):
            return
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
        if ping_task:
            ping_task.cancel()
        if username:
            await recepcion_usuarios_hub.disconnect(username, websocket)


@router.websocket("/ws/admin/digiturno/monitoreo")
async def monitoreo_websocket(
    websocket: WebSocket,
    token: str = Query(..., description="JWT rol ADMIN"),
):
    db: Session = SessionLocal()
    try:
        user = _authenticate_admin_only_token(token, db)
        if not user:
            await websocket.close(code=4403)
            return
    finally:
        db.close()

    joined = False
    ping_task: asyncio.Task | None = None
    try:
        await monitoreo_hub.connect(websocket)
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
                await monitoreo_hub.disconnect(websocket)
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