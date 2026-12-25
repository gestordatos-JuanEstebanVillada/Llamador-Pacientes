"""Desactivación diaria de llamado automático (AUTO) a medianoche America/Bogota."""

from __future__ import annotations

import json
import logging
from datetime import datetime, time, timedelta
from pathlib import Path
from threading import Lock
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models.entities import DigiturnoVentanilla, Usuario
from app.services.audit_service import now_bogota, registrar_auditoria_sync
from app.utils.timezone import today_bogota

logger = logging.getLogger(__name__)

BOGOTA = ZoneInfo("America/Bogota")
CONFIG_PATH = Path(__file__).resolve().parent.parent / "data" / "auto_reset_medianoche.json"
_lock = Lock()

DEFAULT_CONFIG: dict[str, Any] = {
    "auto_reset_medianoche_activo": False,
    "ultimo_reset_auto_fecha": None,
    "ultimo_reset_auto_ts": None,
    "ultimo_reset_auto_cantidad": 0,
}


def _ensure_data_dir() -> None:
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)


def _load_unlocked() -> dict[str, Any]:
    _ensure_data_dir()
    if not CONFIG_PATH.is_file():
        return dict(DEFAULT_CONFIG)
    try:
        raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            return dict(DEFAULT_CONFIG)
        out = dict(DEFAULT_CONFIG)
        out.update(raw)
        return out
    except (OSError, json.JSONDecodeError):
        return dict(DEFAULT_CONFIG)


def _save_unlocked(cfg: dict[str, Any]) -> None:
    _ensure_data_dir()
    CONFIG_PATH.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")


def get_config() -> dict[str, Any]:
    with _lock:
        return _load_unlocked()


def next_midnight_bogota(from_dt: datetime | None = None) -> datetime:
    ref = from_dt or datetime.now(BOGOTA)
    if ref.tzinfo is None:
        ref = ref.replace(tzinfo=BOGOTA)
    else:
        ref = ref.astimezone(BOGOTA)
    return datetime.combine(ref.date() + timedelta(days=1), time(0, 0, 0), tzinfo=BOGOTA)


def config_for_api() -> dict[str, Any]:
    now = datetime.now(BOGOTA)
    with _lock:
        cfg = _load_unlocked()
    activo = bool(cfg.get("auto_reset_medianoche_activo"))
    return {
        "activo": activo,
        "ultimo_reset_fecha": cfg.get("ultimo_reset_auto_fecha"),
        "ultimo_reset_ts": cfg.get("ultimo_reset_auto_ts"),
        "ultimo_reset_cantidad": int(cfg.get("ultimo_reset_auto_cantidad") or 0),
        "proximo_reset_ts": next_midnight_bogota(now).isoformat() if activo else None,
        "server_now": now.isoformat(timespec="seconds"),
    }


def set_auto_reset_medianoche_activo(db: Session, user: Usuario, activo: bool) -> dict[str, Any]:
    with _lock:
        cfg = _load_unlocked()
        was = bool(cfg.get("auto_reset_medianoche_activo"))
        cfg["auto_reset_medianoche_activo"] = activo
        if activo and not was:
            cfg["ultimo_reset_auto_fecha"] = today_bogota().isoformat()
        _save_unlocked(cfg)
    registrar_auditoria_sync(
        db,
        user,
        "DIGITURNO",
        "CONFIG_AUTO_RESET_DIARIO",
        f"auto_reset_medianoche_activo={1 if activo else 0}",
    )
    db.commit()
    return config_for_api()


def ensure_daily_auto_reset(db: Session) -> list[int]:
    """Idempotente: desactiva AUTO una vez por día calendario. Devuelve IDs de ventanillas afectadas."""
    with _lock:
        cfg = _load_unlocked()
        if not cfg.get("auto_reset_medianoche_activo"):
            return []
        hoy = today_bogota().isoformat()
        ultimo = cfg.get("ultimo_reset_auto_fecha")
        if ultimo == hoy:
            return []

        rows = (
            db.query(DigiturnoVentanilla)
            .filter(
                DigiturnoVentanilla.activo == 1,
                DigiturnoVentanilla.llamado_automatico == 1,
            )
            .all()
        )
        ids: list[int] = []
        for vent in rows:
            vent.llamado_automatico = 0
            ids.append(int(vent.id))
        now = now_bogota()
        cfg["ultimo_reset_auto_fecha"] = hoy
        cfg["ultimo_reset_auto_ts"] = now.isoformat(timespec="seconds")
        cfg["ultimo_reset_auto_cantidad"] = len(ids)
        cfg["auto_reset_medianoche_activo"] = True
        _save_unlocked(cfg)

    db.commit()
    registrar_auditoria_sync(
        db,
        None,
        "DIGITURNO",
        "RESET_AUTO_LLAMADO_DIARIO",
        f"ventanillas={','.join(str(i) for i in ids) if ids else 'ninguna'}|cantidad={len(ids)}",
    )
    db.commit()
    return ids