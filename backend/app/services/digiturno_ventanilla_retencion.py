"""Retención de ventanilla tras caída de red (memoria, sin Oracle)."""

from __future__ import annotations

import os
import time
from threading import Lock

_lock = Lock()
# ventanilla_id -> fin de retención (monotonic)
_hasta: dict[int, float] = {}
# user_id -> ventanilla_id retenida principal
_por_usuario: dict[int, int] = {}

RETENCION_RED_SEG = float(os.environ.get("DIGITURNO_RETENCION_VENTANILLA_SEG", "1200"))


def marcar_retencion_red(usuario_id: int, ventanilla_id: int) -> None:
    uid = int(usuario_id)
    vid = int(ventanilla_id)
    hasta = time.monotonic() + RETENCION_RED_SEG
    with _lock:
        _por_usuario[uid] = vid
        _hasta[vid] = hasta


def limpiar_retencion_usuario(usuario_id: int) -> None:
    uid = int(usuario_id)
    with _lock:
        vid = _por_usuario.pop(uid, None)
        if vid is not None:
            _hasta.pop(vid, None)


def limpiar_retencion_ventanilla(ventanilla_id: int) -> None:
    vid = int(ventanilla_id)
    with _lock:
        _hasta.pop(vid, None)
        for uid, v in list(_por_usuario.items()):
            if v == vid:
                _por_usuario.pop(uid, None)


def retencion_activa(ventanilla_id: int) -> bool:
    vid = int(ventanilla_id)
    with _lock:
        hasta = _hasta.get(vid)
    if hasta is None:
        return False
    if time.monotonic() >= hasta:
        limpiar_retencion_ventanilla(vid)
        return False
    return True


def retencion_expirada(ventanilla_id: int) -> bool:
    vid = int(ventanilla_id)
    with _lock:
        hasta = _hasta.get(vid)
    if hasta is None:
        return False
    if time.monotonic() >= hasta:
        limpiar_retencion_ventanilla(vid)
        return True
    return False