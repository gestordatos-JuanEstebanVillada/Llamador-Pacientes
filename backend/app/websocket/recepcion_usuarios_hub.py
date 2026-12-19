"""Notificaciones de config RECEPCION por usuario (sin Oracle)."""

from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import WebSocket

from app.websocket.ws_utils import ws_is_connected, ws_safe_send


class RecepcionUsuariosHub:
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._by_user: dict[str, set[WebSocket]] = {}

    def _norm(self, username: str) -> str:
        return (username or "").strip().upper()

    async def connect(self, username: str, ws: WebSocket) -> None:
        key = self._norm(username)
        async with self._lock:
            self._by_user.setdefault(key, set()).add(ws)

    async def disconnect(self, username: str, ws: WebSocket) -> None:
        key = self._norm(username)
        async with self._lock:
            bucket = self._by_user.get(key)
            if not bucket:
                return
            bucket.discard(ws)
            if not bucket:
                del self._by_user[key]

    async def notify_config_updated(self, username: str | None = None) -> None:
        payload = json.dumps(
            {
                "type": "recepcion_config_actualizada",
                "username": self._norm(username) if username else None,
            },
            default=str,
        )
        async with self._lock:
            if username:
                targets = list(self._by_user.get(self._norm(username), set()))
            else:
                targets = [ws for bucket in self._by_user.values() for ws in bucket]
        for ws in targets:
            if ws_is_connected(ws):
                await ws_safe_send(ws, payload)


recepcion_usuarios_hub = RecepcionUsuariosHub()