"""Utilidades para envío WebSocket tolerante a desconexiones abruptas."""

from __future__ import annotations

import logging

from fastapi import WebSocket, WebSocketDisconnect
from starlette.websockets import WebSocketState

logger = logging.getLogger(__name__)

try:
    from uvicorn.protocols.utils import ClientDisconnected
except ImportError:

    class ClientDisconnected(Exception):  # type: ignore[no-redef]
        """Fallback si uvicorn no expone ClientDisconnected."""


_WS_GONE: tuple[type[BaseException], ...] = (
    WebSocketDisconnect,
    ClientDisconnected,
    ConnectionError,
    RuntimeError,
)


def ws_is_connected(websocket: WebSocket) -> bool:
    return websocket.client_state == WebSocketState.CONNECTED


async def ws_safe_send(websocket: WebSocket, data: str) -> bool:
    """Envía texto; devuelve False si el cliente ya no está conectado."""
    if not ws_is_connected(websocket):
        return False
    try:
        await websocket.send_text(data)
        return True
    except _WS_GONE:
        return False
    except Exception:
        logger.debug("ws_safe_send falló", exc_info=True)
        return False