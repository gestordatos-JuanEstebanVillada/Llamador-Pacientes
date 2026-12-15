"""Configuración de video institucional en pantalla — JSON local (sin Oracle)."""

from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from fastapi import HTTPException, status

from app.utils.timezone import BOGOTA_TZ

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
CONFIG_PATH = DATA_DIR / "pantalla_video_config.json"

YOUTUBE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{11}$")


def ensure_storage_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)


def _iso_actualizado() -> str:
    return datetime.now(BOGOTA_TZ).isoformat(timespec="seconds")


def default_config_dict() -> dict[str, Any]:
    return {
        "tipo": "default",
        "url": "",
        "youtube_id": "",
        "nombre_archivo": "",
        "actualizado_en": _iso_actualizado(),
    }


def _read_raw_config() -> dict[str, Any]:
    ensure_storage_dirs()
    if not CONFIG_PATH.is_file():
        data = default_config_dict()
        _write_raw_config(data)
        return data
    try:
        with CONFIG_PATH.open("r", encoding="utf-8") as f:
            raw = json.load(f)
        if not isinstance(raw, dict):
            return default_config_dict()
        return raw
    except (json.JSONDecodeError, OSError):
        return default_config_dict()


def _write_raw_config(data: dict[str, Any]) -> None:
    ensure_storage_dirs()
    merged = {**default_config_dict(), **data}
    merged["actualizado_en"] = _iso_actualizado()
    merged["url"] = ""
    merged["nombre_archivo"] = ""
    with CONFIG_PATH.open("w", encoding="utf-8") as f:
        json.dump(merged, f, ensure_ascii=False, indent=2)


def resolve_public_config(raw: dict[str, Any] | None = None) -> dict[str, Any]:
    """Config expuesta al frontend (`default` o `youtube` únicamente)."""
    base = default_config_dict()
    data = {**base, **(raw or _read_raw_config())}
    tipo = data.get("tipo") or "default"

    if tipo == "youtube":
        vid = str(data.get("youtube_id") or "").strip()
        if not YOUTUBE_ID_RE.match(vid):
            return default_config_dict()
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


def save_youtube_url(url: str) -> dict[str, Any]:
    vid = extract_youtube_id(url)
    _write_raw_config({"tipo": "youtube", "youtube_id": vid})
    return get_public_config()


def restore_default_video() -> dict[str, Any]:
    _write_raw_config(default_config_dict())
    return get_public_config()