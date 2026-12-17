"""Presencia de pantallas y canal WebSocket para /admin/pantalla-video (solo memoria)."""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass, field
from typing import Any

from fastapi import WebSocket

from app.websocket.ws_utils import ClientDisconnected

_WS_GONE = (ClientDisconnected, ConnectionError, RuntimeError)


@dataclass
class PantallaPresence:
    usuario_id: int
    username: str
    rol: str
    en_linea: bool = False
    sede_id: int | None = None
    sede_nombre: str | None = None
    sala_id: int | None = None
    sala_nombre: str | None = None
    modo_pantalla: str | None = None
    ultima_conexion: str | None = None


class PantallaVideoHub:
    def __init__(self) -> None:
        self._admin: dict[int, WebSocket] = {}
        self._presence: dict[int, PantallaPresence] = {}
        self._lock = asyncio.Lock()

    @staticmethod
    def _wid(ws: WebSocket) -> int:
        return id(ws)

    def upsert_offline_user(self, usuario_id: int, username: str, rol: str) -> None:
        if usuario_id not in self._presence:
            self._presence[usuario_id] = PantallaPresence(
                usuario_id=usuario_id,
                username=username,
                rol=rol,
                en_linea=False,
            )

    def mark_online(
        self,
        usuario_id: int,
        *,
        username: str,
        rol: str,
        sede_id: int | None,
        sede_nombre: str | None,
        sala_id: int | None,
        sala_nombre: str | None,
        modo_pantalla: str | None,
        ultima_conexion: str | None,
    ) -> None:
        self._presence[usuario_id] = PantallaPresence(
            usuario_id=usuario_id,
            username=username,
            rol=rol,
            en_linea=True,
            sede_id=sede_id,
            sede_nombre=sede_nombre,
            sala_id=sala_id,
            sala_nombre=sala_nombre,
            modo_pantalla=modo_pantalla,
            ultima_conexion=ultima_conexion,
        )

    def mark_offline(self, usuario_id: int) -> None:
        row = self._presence.get(usuario_id)
        if row:
            row.en_linea = False

    def get_presence(self, usuario_id: int) -> PantallaPresence | None:
        return self._presence.get(usuario_id)

    def all_presence(self) -> dict[int, PantallaPresence]:
        return dict(self._presence)

    async def connect_admin(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._admin[self._wid(websocket)] = websocket

    async def disconnect_admin(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._admin.pop(self._wid(websocket), None)

    async def _broadcast_admin(self, message: dict[str, Any]) -> None:
        payload = json.dumps(message, default=str)
        async with self._lock:
            targets = list(self._admin.values())
        dead: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_text(payload)
            except _WS_GONE:
                dead.append(ws)
            except Exception:
                dead.append(ws)
        for ws in dead:
            await self.disconnect_admin(ws)

    async def notify_status(self, payload: dict[str, Any]) -> None:
        await self._broadcast_admin({"type": "pantalla_video_status", "data": payload})

    async def notify_config_updated(self, payload: dict[str, Any]) -> None:
        await self._broadcast_admin({"type": "pantalla_video_updated", "data": payload})


pantalla_video_hub = PantallaVideoHub()