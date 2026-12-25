"""Presencia en vivo de operadores Digiturno (facturación / autorizaciones) — solo memoria."""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Awaitable, Callable

logger = logging.getLogger(__name__)

GRACE_RELEASE_SEC = 18.0
STALE_HEARTBEAT_SEC = 42.0

ReleaseCallback = Callable[[int], Awaitable[None]]


class DigiturnoVentanillaPresence:
    def __init__(self) -> None:
        self._ws_count: dict[int, int] = {}
        self._last_seen: dict[int, float] = {}
        self._release_tasks: dict[int, asyncio.Task] = {}
        self._release_cb: ReleaseCallback | None = None

    def set_release_callback(self, cb: ReleaseCallback) -> None:
        self._release_cb = cb

    def register_connection(self, user_id: int) -> None:
        uid = int(user_id)
        self._ws_count[uid] = self._ws_count.get(uid, 0) + 1
        self.touch(uid)
        self._cancel_release(uid)

    def unregister_connection(self, user_id: int) -> None:
        uid = int(user_id)
        count = self._ws_count.get(uid, 0) - 1
        if count <= 0:
            self._ws_count.pop(uid, None)
            self._schedule_release(uid)
        else:
            self._ws_count[uid] = count

    def touch(self, user_id: int) -> None:
        self._last_seen[int(user_id)] = time.monotonic()

    def has_live_connection(self, user_id: int) -> bool:
        return self._ws_count.get(int(user_id), 0) > 0

    def is_user_stale(self, user_id: int) -> bool:
        uid = int(user_id)
        if self.has_live_connection(uid):
            return False
        seen = self._last_seen.get(uid)
        if seen is None:
            return False
        return (time.monotonic() - seen) > STALE_HEARTBEAT_SEC

    def _cancel_release(self, user_id: int) -> None:
        task = self._release_tasks.pop(user_id, None)
        if task and not task.done():
            task.cancel()

    def _schedule_release(self, user_id: int) -> None:
        self._cancel_release(user_id)
        if not self._release_cb:
            return

        async def _run() -> None:
            try:
                await asyncio.sleep(GRACE_RELEASE_SEC)
                if self.has_live_connection(user_id):
                    return
                await self._release_cb(user_id)
            except asyncio.CancelledError:
                return
            except Exception:
                logger.debug("ventanilla_presence release user_id=%s", user_id, exc_info=True)

        self._release_tasks[user_id] = asyncio.create_task(_run())


digiturno_ventanilla_presence = DigiturnoVentanillaPresence()