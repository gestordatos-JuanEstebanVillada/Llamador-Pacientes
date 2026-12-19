"""Permisos por usuario RECEPCION — JSON local (sin Oracle)."""

from __future__ import annotations

import json
import threading
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.entities import Sala, Sede, Usuario
from app.utils.timezone import BOGOTA_TZ

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
CONFIG_PATH = DATA_DIR / "recepcion_usuarios_config.json"
_write_lock = threading.Lock()


def _norm_username(username: str | None) -> str:
    return (username or "").strip().upper()


def _iso_now() -> str:
    return datetime.now(BOGOTA_TZ).isoformat(timespec="seconds")


def default_entry() -> dict[str, Any]:
    return {
        "todas_sedes_salas": True,
        "sedes_permitidas": [],
        "salas_permitidas": [],
        "pedir_cedula": True,
        "actualizado_por": None,
        "actualizado_en": None,
    }


def ensure_storage_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)


def _read_raw() -> dict[str, Any]:
    ensure_storage_dirs()
    if not CONFIG_PATH.is_file():
        return {}
    try:
        with CONFIG_PATH.open("r", encoding="utf-8") as f:
            raw = json.load(f)
        return raw if isinstance(raw, dict) else {}
    except (json.JSONDecodeError, OSError):
        return {}


def _atomic_write(data: dict[str, Any]) -> None:
    with _write_lock:
        ensure_storage_dirs()
        tmp = CONFIG_PATH.with_suffix(".json.tmp")
        with tmp.open("w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        tmp.replace(CONFIG_PATH)


def get_recepcion_user_config(username: str | None) -> dict[str, Any]:
    key = _norm_username(username)
    if not key:
        return default_entry()
    raw = _read_raw()
    entry = raw.get(key)
    if not isinstance(entry, dict):
        return default_entry()
    base = default_entry()
    base.update({k: entry.get(k, base[k]) for k in base if k in entry})
    base["todas_sedes_salas"] = bool(entry.get("todas_sedes_salas", True))
    base["pedir_cedula"] = bool(entry.get("pedir_cedula", True))
    base["sedes_permitidas"] = [int(x) for x in (entry.get("sedes_permitidas") or []) if str(x).strip()]
    base["salas_permitidas"] = [int(x) for x in (entry.get("salas_permitidas") or []) if str(x).strip()]
    return base


def is_admin_or_gestor(rol: str | None) -> bool:
    r = (rol or "").strip().upper()
    return r in ("ADMIN", "GESTOR")


def effective_pedir_cedula(user: Usuario) -> bool:
    if is_admin_or_gestor(user.rol):
        return True
    if (user.rol or "").strip().upper() != "RECEPCION":
        return True
    return bool(get_recepcion_user_config(user.username).get("pedir_cedula", True))


def _catalogo_sedes_salas(db: Session) -> list[dict[str, Any]]:
    sedes = (
        db.query(Sede)
        .filter(Sede.activo == 1)
        .order_by(Sede.nombre)
        .all()
    )
    salas = (
        db.query(Sala)
        .filter(Sala.activo == 1)
        .order_by(Sala.nombre)
        .all()
    )
    by_sede: dict[int, list[dict[str, Any]]] = {}
    for s in salas:
        by_sede.setdefault(int(s.sede_id), []).append(
            {"id": int(s.id), "nombre": s.nombre, "sede_id": int(s.sede_id), "activo": True}
        )
    out: list[dict[str, Any]] = []
    for sede in sedes:
        sid = int(sede.id)
        out.append(
            {
                "id": sid,
                "nombre": sede.nombre,
                "activo": True,
                "salas": by_sede.get(sid, []),
            }
        )
    return out


def _resumen_acceso(
    cfg: dict[str, Any],
    catalogo: list[dict[str, Any]],
    sin_accesos: bool,
) -> str:
    if sin_accesos:
        return "Sin pisos activos"
    if cfg.get("todas_sedes_salas"):
        return "Todas las sedes y pisos"
    sede_names = {s["id"]: s["nombre"] for s in catalogo}
    sala_to_name: dict[int, str] = {}
    sala_to_sede: dict[int, int] = {}
    for s in catalogo:
        for sala in s.get("salas") or []:
            sala_to_name[int(sala["id"])] = str(sala["nombre"])
            sala_to_sede[int(sala["id"])] = int(s["id"])
    salas_ids = [int(x) for x in cfg.get("salas_permitidas") or []]
    if not salas_ids:
        return "Personalizado (sin salas)"
    parts: list[str] = []
    for sala_id in salas_ids[:3]:
        sede_id = sala_to_sede.get(sala_id)
        sede_nom = sede_names.get(sede_id, "Sede") if sede_id else "Sede"
        sala_nom = sala_to_name.get(sala_id, f"Piso {sala_id}")
        parts.append(f"{sede_nom} · {sala_nom}")
    if len(salas_ids) > 3:
        parts.append(f"+{len(salas_ids) - 3}")
    return " · ".join(parts)


def _filtrar_catalogo_efectivo(
    cfg: dict[str, Any],
    catalogo: list[dict[str, Any]],
    *,
    admin: bool,
) -> tuple[list[dict[str, Any]], bool]:
    if admin:
        return catalogo, False
    if cfg.get("todas_sedes_salas"):
        return catalogo, False
    sedes_ok = {int(x) for x in cfg.get("sedes_permitidas") or []}
    salas_ok = {int(x) for x in cfg.get("salas_permitidas") or []}
    out: list[dict[str, Any]] = []
    for sede in catalogo:
        sid = int(sede["id"])
        if sid not in sedes_ok:
            continue
        salas = [s for s in (sede.get("salas") or []) if int(s["id"]) in salas_ok]
        if salas:
            copy = dict(sede)
            copy["salas"] = salas
            out.append(copy)
    sin_accesos = len(out) == 0
    return out, sin_accesos


def assert_sede_sala_permitida(
    user: Usuario,
    *,
    sede_id: int,
    sala_id: int,
) -> None:
    if is_admin_or_gestor(user.rol):
        return
    if (user.rol or "").strip().upper() != "RECEPCION":
        return
    cfg = get_recepcion_user_config(user.username)
    if cfg.get("todas_sedes_salas"):
        return
    sedes_ok = {int(x) for x in cfg.get("sedes_permitidas") or []}
    salas_ok = {int(x) for x in cfg.get("salas_permitidas") or []}
    if int(sede_id) not in sedes_ok or int(sala_id) not in salas_ok:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tiene acceso a esta sede o piso/sala.",
        )


def list_admin(db: Session) -> dict[str, Any]:
    catalogo = _catalogo_sedes_salas(db)
    users = (
        db.query(Usuario)
        .filter(Usuario.rol == "RECEPCION", Usuario.activo == 1)
        .order_by(Usuario.username)
        .all()
    )
    raw = _read_raw()
    rows: list[dict[str, Any]] = []
    total_pedir = 0
    total_custom = 0
    for u in users:
        key = _norm_username(u.username)
        stored = raw.get(key) if key in raw else None
        cfg = get_recepcion_user_config(u.username)
        es_personalizado = not cfg.get("todas_sedes_salas") or key in raw
        _, sin_accesos = _filtrar_catalogo_efectivo(cfg, catalogo, admin=False)
        if cfg.get("pedir_cedula", True):
            total_pedir += 1
        if not cfg.get("todas_sedes_salas"):
            total_custom += 1
        rows.append(
            {
                "id": int(u.id),
                "username": u.username,
                "nombre": None,
                "config": cfg,
                "es_personalizado": bool(es_personalizado and not cfg.get("todas_sedes_salas")),
                "sin_accesos_activos": sin_accesos and not cfg.get("todas_sedes_salas"),
                "resumen_acceso": _resumen_acceso(cfg, catalogo, sin_accesos and not cfg.get("todas_sedes_salas")),
            }
        )
    return {
        "usuarios": rows,
        "catalogo_sedes": catalogo,
        "total_recepcion": len(users),
        "total_pedir_cedula": total_pedir,
        "total_restriccion_personalizada": total_custom,
    }


def save_user_config(
    db: Session,
    *,
    username: str,
    body: dict[str, Any],
    actualizado_por: str,
) -> dict[str, Any]:
    target = _norm_username(username)
    user = db.query(Usuario).filter(Usuario.activo == 1).all()
    matched = None
    for u in user:
        if _norm_username(u.username) == target:
            matched = u
            break
    if not matched or (matched.rol or "").strip().upper() != "RECEPCION":
        raise HTTPException(status_code=404, detail="Usuario RECEPCION no encontrado")

    todas = bool(body.get("todas_sedes_salas", True))
    pedir = bool(body.get("pedir_cedula", True))
    sedes_in = [int(x) for x in body.get("sedes_permitidas") or []]
    salas_in = [int(x) for x in body.get("salas_permitidas") or []]

    catalogo = _catalogo_sedes_salas(db)
    sede_ids_valid = {int(s["id"]) for s in catalogo}
    sala_map: dict[int, int] = {}
    for s in catalogo:
        for sala in s.get("salas") or []:
            sala_map[int(sala["id"])] = int(s["id"])

    if not todas:
        sedes_ok = [s for s in sedes_in if s in sede_ids_valid]
        salas_ok = [s for s in salas_in if s in sala_map and sala_map[s] in sedes_ok]
        if not sedes_ok or not salas_ok:
            raise HTTPException(
                status_code=400,
                detail="Seleccione al menos una sede activa y un piso/sala que pertenezca a esas sedes.",
            )
        sedes_in, salas_in = sedes_ok, salas_ok
    else:
        sedes_in, salas_in = [], []

    entry = {
        "todas_sedes_salas": todas,
        "sedes_permitidas": sedes_in,
        "salas_permitidas": salas_in,
        "pedir_cedula": pedir,
        "actualizado_por": actualizado_por,
        "actualizado_en": _iso_now(),
    }
    raw = _read_raw()
    raw[target] = entry
    _atomic_write(raw)
    return get_recepcion_user_config(matched.username)


def reset_user_config(username: str, *, actualizado_por: str) -> dict[str, Any]:
    key = _norm_username(username)
    raw = _read_raw()
    if key in raw:
        del raw[key]
        _atomic_write(raw)
    return default_entry()


def mi_config(db: Session, user: Usuario) -> dict[str, Any]:
    admin = is_admin_or_gestor(user.rol)
    cfg = default_entry() if admin else get_recepcion_user_config(user.username)
    if admin:
        cfg = {**default_entry(), "pedir_cedula": True}
    catalogo = _catalogo_sedes_salas(db)
    sedes_filtradas, sin_accesos = _filtrar_catalogo_efectivo(cfg, catalogo, admin=admin)
    return {
        "todas_sedes_salas": bool(cfg.get("todas_sedes_salas", True)) if not admin else True,
        "sedes_permitidas": list(cfg.get("sedes_permitidas") or []),
        "salas_permitidas": list(cfg.get("salas_permitidas") or []),
        "pedir_cedula": bool(cfg.get("pedir_cedula", True)),
        "sin_accesos_activos": sin_accesos and not admin,
        "sedes": sedes_filtradas,
    }