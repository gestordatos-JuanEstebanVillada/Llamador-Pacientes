import asyncio
import json
from typing import Any

from fastapi import WebSocket


class AdminPresenceManager:
    def __init__(self) -> None:
        self._sockets: dict[int, WebSocket] = {}
        self._lock = asyncio.Lock()

    @staticmethod
    def _wid(ws: WebSocket) -> int:
        return id(ws)

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        wid = self._wid(websocket)
        async with self._lock:
            self._sockets[wid] = websocket

    async def disconnect(self, websocket: WebSocket) -> None:
        wid = self._wid(websocket)
        async with self._lock:
            self._sockets.pop(wid, None)

    async def broadcast(self, message: dict[str, Any]) -> None:
        payload = json.dumps(message, default=str)
        async with self._lock:
            targets = list(self._sockets.values())
        dead: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_text(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            await self.disconnect(ws)


admin_presence_manager = AdminPresenceManager()


async def notify_consultorios_presencia_actualizada() -> None:
    await admin_presence_manager.broadcast({"type": "CONSULTORIOS_PRESENCIA_ACTUALIZADA"})