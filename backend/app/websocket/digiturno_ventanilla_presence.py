"""Presencia en vivo de operadores Digiturno (facturación / autorizaciones) — solo memoria."""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Awaitable, Callable

logger = logging.getLogger(__name__)

PAGEHIDE_GRACE_SEC = 13.0
STALE_HEARTBEAT_SEC = 42.0

ReleaseCallback = Callable[[int], Awaitable[None]]
NetworkDisconnectCallback = Callable[[int], Awaitable[None]]


class DigiturnoVentanillaPresence:
    def __init__(self) -> None:
        self._ws_count: dict[int, int] = {}
        self._last_seen: dict[int, float] = {}
        self._active_tabs: dict[int, set[str]] = {}
        self._stale_tasks: dict[int, asyncio.Task] = {}
        self._pagehide_tasks: dict[int, asyncio.Task] = {}
        self._network_disconnect_cb: NetworkDisconnectCallback | None = None
        self._full_release_cb: ReleaseCallback | None = None

    def set_callbacks(
        self,
        *,
        network_disconnect: NetworkDisconnectCallback,
        full_release: ReleaseCallback,
    ) -> None:
        self._network_disconnect_cb = network_disconnect
        self._full_release_cb = full_release

    def register_connection(self, user_id: int, *, tab_id: str | None = None) -> None:
        uid = int(user_id)
        self._ws_count[uid] = self._ws_count.get(uid, 0) + 1
        self.touch(uid)
        if tab_id:
            self._active_tabs.setdefault(uid, set()).add(tab_id.strip())
        self._cancel_stale(uid)
        self._cancel_pagehide(uid)

    def unregister_connection(self, user_id: int, *, tab_id: str | None = None) -> None:
        uid = int(user_id)
        if tab_id:
            tabs = self._active_tabs.get(uid)
            if tabs is not None:
                tabs.discard(tab_id.strip())
        count = self._ws_count.get(uid, 0) - 1
        if count <= 0:
            self._ws_count.pop(uid, None)
            self._schedule_stale_disconnect(uid)
        else:
            self._ws_count[uid] = count

    def notify_pagehide(self, user_id: int, tab_id: str) -> None:
        uid = int(user_id)
        tid = (tab_id or "").strip()
        if tid:
            tabs = self._active_tabs.get(uid)
            if tabs is not None:
                tabs.discard(tid)
        if self.has_live_connection(uid):
            return
        if self._active_tabs.get(uid):
            return
        self._schedule_pagehide_release(uid)

    def remember_tab(self, user_id: int, tab_id: str) -> None:
        tid = (tab_id or "").strip()
        if not tid:
            return
        uid = int(user_id)
        self._active_tabs.setdefault(uid, set()).add(tid)
        self._cancel_pagehide(uid)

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

    def _cancel_stale(self, user_id: int) -> None:
        task = self._stale_tasks.pop(user_id, None)
        if task and not task.done():
            task.cancel()

    def _cancel_pagehide(self, user_id: int) -> None:
        task = self._pagehide_tasks.pop(user_id, None)
        if task and not task.done():
            task.cancel()

    def _schedule_stale_disconnect(self, user_id: int) -> None:
        self._cancel_stale(user_id)
        if not self._network_disconnect_cb:
            return

        async def _run() -> None:
            try:
                await asyncio.sleep(STALE_HEARTBEAT_SEC)
                if self.has_live_connection(user_id):
                    return
                if not self.is_user_stale(user_id):
                    return
                await self._network_disconnect_cb(user_id)
            except asyncio.CancelledError:
                return
            except Exception:
                logger.debug("ventanilla_presence stale user_id=%s", user_id, exc_info=True)

        self._stale_tasks[user_id] = asyncio.create_task(_run())

    def _schedule_pagehide_release(self, user_id: int) -> None:
        self._cancel_pagehide(user_id)
        if not self._full_release_cb:
            return

        async def _run() -> None:
            try:
                await asyncio.sleep(PAGEHIDE_GRACE_SEC)
                if self.has_live_connection(user_id):
                    return
                if self._active_tabs.get(user_id):
                    return
                await self._full_release_cb(user_id)
            except asyncio.CancelledError:
                return
            except Exception:
                logger.debug("ventanilla_presence pagehide user_id=%s", user_id, exc_info=True)

        self._pagehide_tasks[user_id] = asyncio.create_task(_run())


digiturno_ventanilla_presence = DigiturnoVentanillaPresence()