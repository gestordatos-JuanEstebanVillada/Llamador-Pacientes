"""Configuración de video institucional en pantalla — JSON local (sin Oracle)."""

from __future__ import annotations

import json
import re
import threading
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.entities import Sede, Sala, Usuario
from app.utils.timezone import BOGOTA_TZ

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
CONFIG_PATH = DATA_DIR / "pantalla_video_config.json"

YOUTUBE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{11}$")
_write_lock = threading.Lock()


def ensure_storage_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)


def _iso_actualizado() -> str:
    return datetime.now(BOGOTA_TZ).isoformat(timespec="seconds")


def is_pantalla_rol(rol: str | None) -> bool:
    normalized = (rol or "").strip().upper()
    return normalized == "PANTALLA" or normalized.startswith("PANTALLA_")


def default_public_dict() -> dict[str, Any]:
    return {
        "tipo": "default",
        "url": "",
        "youtube_id": "",
        "nombre_archivo": "",
        "actualizado_en": _iso_actualizado(),
    }


def _empty_storage() -> dict[str, Any]:
    return {
        "default_video": {
            "tipo": "default",
            "url": "",
            "video_id": "",
            "updated_at": _iso_actualizado(),
            "updated_by": "",
        },
        "pantallas": {},
    }


def _read_file_raw() -> dict[str, Any]:
    ensure_storage_dirs()
    if not CONFIG_PATH.is_file():
        return {}
    try:
        with CONFIG_PATH.open("r", encoding="utf-8") as f:
            raw = json.load(f)
        return raw if isinstance(raw, dict) else {}
    except (json.JSONDecodeError, OSError):
        return {}


def _atomic_write_storage(data: dict[str, Any]) -> None:
    with _write_lock:
        ensure_storage_dirs()
        tmp = CONFIG_PATH.with_suffix(".json.tmp")
        with tmp.open("w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        tmp.replace(CONFIG_PATH)


def _legacy_flat_to_storage(raw: dict[str, Any]) -> dict[str, Any]:
    pub = resolve_public_config(raw)
    tipo = pub["tipo"]
    video_id = pub.get("youtube_id") or ""
    return {
        "default_video": {
            "tipo": tipo,
            "url": "",
            "video_id": video_id,
            "updated_at": str(pub.get("actualizado_en") or _iso_actualizado()),
            "updated_by": "",
        },
        "pantallas": {},
    }


def load_storage() -> dict[str, Any]:
    raw = _read_file_raw()
    if not raw:
        data = _empty_storage()
        _atomic_write_storage(data)
        return data
    if "default_video" in raw and isinstance(raw.get("pantallas"), dict):
        return raw
    migrated = _legacy_flat_to_storage(raw)
    _atomic_write_storage(migrated)
    return migrated


def _entry_to_public(entry: dict[str, Any] | None) -> dict[str, Any]:
    base = default_public_dict()
    if not entry:
        return base
    tipo = str(entry.get("tipo") or "default")
    updated = str(entry.get("updated_at") or entry.get("actualizado_en") or base["actualizado_en"])
    if tipo == "youtube":
        vid = str(entry.get("video_id") or entry.get("youtube_id") or "").strip()
        if not YOUTUBE_ID_RE.match(vid):
            return {**base, "actualizado_en": updated}
        return {
            "tipo": "youtube",
            "url": "",
            "youtube_id": vid,
            "nombre_archivo": "",
            "actualizado_en": updated,
        }
    return {
        "tipo": "default",
        "url": "",
        "youtube_id": "",
        "nombre_archivo": "",
        "actualizado_en": updated,
    }


def resolve_public_config(raw: dict[str, Any] | None = None) -> dict[str, Any]:
    """Config expuesta al frontend (`default` o `youtube` únicamente)."""
    if raw is None:
        storage = load_storage()
        return _entry_to_public(storage.get("default_video"))
    if "default_video" in raw:
        return _entry_to_public(raw.get("default_video"))
    base = default_public_dict()
    data = {**base, **raw}
    tipo = data.get("tipo") or "default"
    if tipo == "youtube":
        vid = str(data.get("youtube_id") or data.get("video_id") or "").strip()
        if not YOUTUBE_ID_RE.match(vid):
            return default_public_dict()
        return {
            "tipo": "youtube",
            "url": "",
            "youtube_id": vid,
            "nombre_archivo": "",
            "actualizado_en": str(data.get("actualizado_en") or base["actualizado_en"]),
        }
    return {
        "tipo": "default",
        "url": "",
        "youtube_id": "",
        "nombre_archivo": "",
        "actualizado_en": str(data.get("actualizado_en") or base["actualizado_en"]),
    }


def get_public_config() -> dict[str, Any]:
    return resolve_public_config()


def pantalla_storage_key(usuario_id: int) -> str:
    return str(usuario_id)


def get_effective_public_config(usuario_id: int) -> dict[str, Any]:
    storage = load_storage()
    overrides = storage.get("pantallas") or {}
    key = pantalla_storage_key(usuario_id)
    override = overrides.get(key)
    if isinstance(override, dict) and override.get("tipo"):
        return _entry_to_public(override)
    return _entry_to_public(storage.get("default_video"))


def has_personalizado(usuario_id: int) -> bool:
    storage = load_storage()
    overrides = storage.get("pantallas") or {}
    return pantalla_storage_key(usuario_id) in overrides


def usuario_ids_with_override() -> set[int]:
    storage = load_storage()
    out: set[int] = set()
    for key, row in (storage.get("pantallas") or {}).items():
        if not isinstance(row, dict):
            continue
        uid = row.get("usuario_id")
        if isinstance(uid, int):
            out.add(uid)
        else:
            try:
                out.add(int(str(key)))
            except ValueError:
                pass
    return out


def list_pantalla_usuarios(db: Session) -> list[Usuario]:
    rows = (
        db.query(Usuario)
        .filter(Usuario.activo == 1)
        .order_by(func.upper(Usuario.username))
        .all()
    )
    return [u for u in rows if is_pantalla_rol(u.rol)]


def extract_youtube_id(url: str) -> str:
    raw = (url or "").strip()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ingresa un enlace de YouTube.")
    if YOUTUBE_ID_RE.match(raw):
        return raw

    if "://" not in raw:
        raw = f"https://{raw}"

    parsed = urlparse(raw)
    host = (parsed.netloc or "").lower().replace("www.", "")

    if host in ("youtu.be",):
        candidate = parsed.path.lstrip("/").split("/")[0]
        if YOUTUBE_ID_RE.match(candidate):
            return candidate

    if host in ("youtube.com", "m.youtube.com", "music.youtube.com"):
        path = parsed.path or ""
        if path.startswith("/watch"):
            qs = parse_qs(parsed.query)
            vid_list = qs.get("v") or []
            if vid_list and YOUTUBE_ID_RE.match(vid_list[0]):
                return vid_list[0]
        for prefix in ("/embed/", "/shorts/", "/live/"):
            if path.startswith(prefix):
                candidate = path[len(prefix) :].split("/")[0]
                if YOUTUBE_ID_RE.match(candidate):
                    return candidate

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Enlace de YouTube no válido. Usa watch, youtu.be, shorts o embed.",
    )


def _save_storage(storage: dict[str, Any]) -> dict[str, Any]:
    _atomic_write_storage(storage)
    return storage


def save_global_youtube(url: str, *, updated_by: str) -> dict[str, Any]:
    vid = extract_youtube_id(url)
    storage = load_storage()
    storage["default_video"] = {
        "tipo": "youtube",
        "url": url.strip(),
        "video_id": vid,
        "updated_at": _iso_actualizado(),
        "updated_by": updated_by,
    }
    _save_storage(storage)
    return get_public_config()


def save_global_default(*, updated_by: str) -> dict[str, Any]:
    storage = load_storage()
    storage["default_video"] = {
        "tipo": "default",
        "url": "",
        "video_id": "",
        "updated_at": _iso_actualizado(),
        "updated_by": updated_by,
    }
    _save_storage(storage)
    return get_public_config()


def apply_global_to_all(*, youtube_url: str | None, use_default: bool, updated_by: str) -> dict[str, Any]:
    storage = load_storage()
    if use_default:
        storage["default_video"] = {
            "tipo": "default",
            "url": "",
            "video_id": "",
            "updated_at": _iso_actualizado(),
            "updated_by": updated_by,
        }
    else:
        vid = extract_youtube_id(youtube_url or "")
        storage["default_video"] = {
            "tipo": "youtube",
            "url": (youtube_url or "").strip(),
            "video_id": vid,
            "updated_at": _iso_actualizado(),
            "updated_by": updated_by,
        }
    storage["pantallas"] = {}
    _save_storage(storage)
    return get_public_config()


def save_pantalla_youtube(
    usuario_id: int,
    username: str,
    url: str,
    *,
    updated_by: str,
) -> dict[str, Any]:
    vid = extract_youtube_id(url)
    storage = load_storage()
    key = pantalla_storage_key(usuario_id)
    storage.setdefault("pantallas", {})
    storage["pantallas"][key] = {
        "usuario_id": usuario_id,
        "username": username,
        "tipo": "youtube",
        "url": url.strip(),
        "video_id": vid,
        "updated_at": _iso_actualizado(),
        "updated_by": updated_by,
    }
    _save_storage(storage)
    return get_effective_public_config(usuario_id)


def save_pantalla_default_override(
    usuario_id: int,
    username: str,
    *,
    updated_by: str,
) -> dict[str, Any]:
    storage = load_storage()
    key = pantalla_storage_key(usuario_id)
    storage.setdefault("pantallas", {})
    storage["pantallas"][key] = {
        "usuario_id": usuario_id,
        "username": username,
        "tipo": "default",
        "url": "",
        "video_id": "",
        "updated_at": _iso_actualizado(),
        "updated_by": updated_by,
    }
    _save_storage(storage)
    return get_effective_public_config(usuario_id)


def clear_pantalla_override(usuario_id: int) -> dict[str, Any]:
    storage = load_storage()
    key = pantalla_storage_key(usuario_id)
    pantallas = storage.get("pantallas") or {}
    if key in pantallas:
        del pantallas[key]
        storage["pantallas"] = pantallas
        _save_storage(storage)
    return get_effective_public_config(usuario_id)


# Compatibilidad endpoints legacy
def save_youtube_url(url: str) -> dict[str, Any]:
    return save_global_youtube(url, updated_by="LEGACY")


def restore_default_video() -> dict[str, Any]:
    return save_global_default(updated_by="LEGACY")


def build_admin_snapshot(
    db: Session,
    *,
    live_presence: dict[int, Any],
) -> dict[str, Any]:
    storage = load_storage()
    default_pub = _entry_to_public(storage.get("default_video"))
    default_raw = storage.get("default_video") or {}
    usuarios = list_pantalla_usuarios(db)
    pantallas_list: list[dict[str, Any]] = []
    en_linea = 0
    con_personalizado = 0

    sala_cache: dict[int, Sala | None] = {}
    sede_cache: dict[int, Sede | None] = {}

    def _sala(sala_id: int | None) -> Sala | None:
        if sala_id is None:
            return None
        if sala_id not in sala_cache:
            sala_cache[sala_id] = db.query(Sala).filter(Sala.id == sala_id).first()
        return sala_cache[sala_id]

    def _sede(sede_id: int | None) -> Sede | None:
        if sede_id is None:
            return None
        if sede_id not in sede_cache:
            sede_cache[sede_id] = db.query(Sede).filter(Sede.id == sede_id).first()
        return sede_cache[sede_id]

    overrides = storage.get("pantallas") or {}

    for user in usuarios:
        key = pantalla_storage_key(user.id)
        override = overrides.get(key) if isinstance(overrides.get(key), dict) else None
        es_personalizado = override is not None
        video_efectivo = _entry_to_public(override) if es_personalizado else default_pub
        if es_personalizado:
            con_personalizado += 1

        presence = live_presence.get(user.id)
        en_linea_row = bool(getattr(presence, "en_linea", False)) if presence else False
        if en_linea_row:
            en_linea += 1

        sede_nombre = getattr(presence, "sede_nombre", None) if presence else None
        sala_nombre = getattr(presence, "sala_nombre", None) if presence else None
        modo = getattr(presence, "modo_pantalla", None) if presence else None
        sede_id = getattr(presence, "sede_id", None) if presence else None
        sala_id = getattr(presence, "sala_id", None) if presence else None

        if en_linea_row and sala_id and not sala_nombre:
            sala = _sala(sala_id)
            if sala:
                sala_nombre = sala.nombre
                sede_id = sala.sede_id
        if en_linea_row and sede_id and not sede_nombre:
            sede = _sede(sede_id)
            if sede:
                sede_nombre = sede.nombre

        updated_at = ""
        if override:
            updated_at = str(override.get("updated_at") or "")
        elif not es_personalizado:
            updated_at = str(default_raw.get("updated_at") or default_pub.get("actualizado_en") or "")

        pantallas_list.append(
            {
                "usuario_id": user.id,
                "username": user.username,
                "rol": user.rol,
                "en_linea": en_linea_row,
                "sede_id": sede_id,
                "sede_nombre": sede_nombre,
                "sala_id": sala_id,
                "sala_nombre": sala_nombre,
                "modo_pantalla": modo,
                "ultima_conexion": getattr(presence, "ultima_conexion", None) if presence else None,
                "es_personalizado": es_personalizado,
                "video_efectivo": video_efectivo,
                "updated_at": updated_at,
            }
        )

    total = len(pantallas_list)
    return {
        "default_video": {
            **default_pub,
            "updated_at": str(default_raw.get("updated_at") or default_pub.get("actualizado_en") or ""),
            "updated_by": str(default_raw.get("updated_by") or ""),
        },
        "pantallas": pantallas_list,
        "resumen": {
            "total_pantallas": total,
            "en_linea": en_linea,
            "con_video_personalizado": con_personalizado,
            "usando_global": total - con_personalizado,
        },
    }