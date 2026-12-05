from __future__ import annotations

import threading
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session, joinedload

from app.models.entities import Auditoria, Consultorio, Medico, Sala, Sede, Usuario
from app.services.audit_service import now_bogota

BOGOTA = ZoneInfo("America/Bogota")
PRESENCE_TTL_SECONDS = 45

_lock = threading.Lock()
# usuario_id -> session
ACTIVE_CONSULTORIO_PRESENCE: dict[int, dict[str, Any]] = {}


@dataclass
class PresenceRecord:
    usuario_id: int
    username: str
    medico_id: int | None
    medico_nombre: str
    sede_id: int
    sede_nombre: str
    sala_id: int
    sala_nombre: str
    consultorio_id: int
    consultorio_numero: str
    consultorio_descripcion: str | None
    connected_at: datetime
    last_seen: datetime


def _prune_locked(now: datetime) -> None:
    stale = [
        uid
        for uid, row in ACTIVE_CONSULTORIO_PRESENCE.items()
        if (now - row["last_seen"]).total_seconds() > PRESENCE_TTL_SECONDS
    ]
    for uid in stale:
        ACTIVE_CONSULTORIO_PRESENCE.pop(uid, None)


def touch_presence(
    db: Session,
    user: Usuario,
    *,
    sede_id: int,
    sala_id: int,
    consultorio_id: int,
) -> PresenceRecord:
    consultorio = (
        db.query(Consultorio)
        .options(joinedload(Consultorio.sala).joinedload(Sala.sede))
        .filter(Consultorio.id == consultorio_id, Consultorio.activo == 1)
        .first()
    )
    if not consultorio or consultorio.sala_id != sala_id:
        raise ValueError("Consultorio no válido para la sala indicada")
    sala = consultorio.sala
    if not sala or sala.sede_id != sede_id:
        raise ValueError("Sede o sala no coinciden con el consultorio")
    sede = sala.sede
    medico_nombre = ""
    if user.medico_id:
        med = db.query(Medico).filter(Medico.id == user.medico_id).first()
        medico_nombre = (med.nombre if med else "") or ""
    now = now_bogota()
    with _lock:
        _prune_locked(now)
        prev = ACTIVE_CONSULTORIO_PRESENCE.get(user.id)
        connected_at = prev["connected_at"] if prev and prev.get("consultorio_id") == consultorio_id else now
        row = {
            "usuario_id": user.id,
            "username": user.username,
            "medico_id": user.medico_id,
            "medico_nombre": medico_nombre,
            "sede_id": sede_id,
            "sede_nombre": sede.nombre if sede else "",
            "sala_id": sala_id,
            "sala_nombre": sala.nombre,
            "consultorio_id": consultorio_id,
            "consultorio_numero": consultorio.numero,
            "consultorio_descripcion": consultorio.descripcion,
            "connected_at": connected_at,
            "last_seen": now,
        }
        ACTIVE_CONSULTORIO_PRESENCE[user.id] = row
        return PresenceRecord(**row)


def clear_presence_usuario(usuario_id: int) -> bool:
    with _lock:
        _prune_locked(now_bogota())
        return ACTIVE_CONSULTORIO_PRESENCE.pop(usuario_id, None) is not None


def snapshot_presence() -> list[dict[str, Any]]:
    now = now_bogota()
    with _lock:
        _prune_locked(now)
        return [dict(v) for v in ACTIVE_CONSULTORIO_PRESENCE.values()]


def _format_time_ampm(dt: datetime) -> str:
    aware = dt.replace(tzinfo=BOGOTA) if dt.tzinfo is None else dt.astimezone(BOGOTA)
    return aware.strftime("%I:%M %p").lstrip("0").replace(" 0", " ")


def _minutes_connected(connected_at: datetime, now: datetime) -> int:
    delta = now - connected_at
    return max(0, int(delta.total_seconds() // 60))


def _audit_stats_today(db: Session) -> dict[int, dict[str, Any]]:
    """Llamados del día por usuario_id desde auditoría LLAMAR_PACIENTE."""
    today = now_bogota().date()
    start = datetime.combine(today, datetime.min.time())
    rows = (
        db.query(Auditoria.usuario_id, Auditoria.fecha)
        .filter(
            Auditoria.accion == "LLAMAR_PACIENTE",
            Auditoria.fecha >= start,
        )
        .all()
    )
    stats: dict[int, dict[str, Any]] = {}
    for usuario_id, fecha in rows:
        if usuario_id is None:
            continue
        bucket = stats.setdefault(usuario_id, {"llamados_hoy": 0, "ultimo": None})
        bucket["llamados_hoy"] += 1
        if bucket["ultimo"] is None or fecha > bucket["ultimo"]:
            bucket["ultimo"] = fecha
    out: dict[int, dict[str, Any]] = {}
    for uid, b in stats.items():
        ultimo = b["ultimo"]
        out[uid] = {
            "llamados_hoy": b["llamados_hoy"],
            "ultimo_llamado_hora": _format_time_ampm(ultimo) if ultimo else None,
        }
    return out


def build_consultorios_en_vivo(db: Session) -> dict[str, Any]:
    now = now_bogota()
    presence_by_consultorio: dict[int, dict[str, Any]] = {}
    for row in snapshot_presence():
        cid = int(row["consultorio_id"])
        connected_at = row["connected_at"]
        presence_by_consultorio[cid] = {
            **row,
            "connected_at_hora": _format_time_ampm(connected_at),
            "minutos_conectado": _minutes_connected(connected_at, now),
            "ocupado": True,
        }

    audit_by_user = _audit_stats_today(db)

    consultorios = (
        db.query(Consultorio)
        .join(Sala, Consultorio.sala_id == Sala.id)
        .join(Sede, Sala.sede_id == Sede.id)
        .options(joinedload(Consultorio.sala).joinedload(Sala.sede))
        .filter(Consultorio.activo == 1, Sala.activo == 1, Sede.activo == 1)
        .order_by(Sede.nombre, Sala.nombre, Consultorio.numero)
        .all()
    )

    sedes_map: dict[int, dict] = {}
    total = 0
    ocupados = 0

    for c in consultorios:
        sala = c.sala
        sede = sala.sede if sala else None
        if not sala or not sede:
            continue
        total += 1
        pres = presence_by_consultorio.get(c.id)
        ocupado = pres is not None
        if ocupado:
            ocupados += 1
        uid = pres["usuario_id"] if pres else None
        audit = audit_by_user.get(uid, {}) if uid else {}
        consultorio_out = {
            "consultorio_id": c.id,
            "numero": c.numero,
            "descripcion": c.descripcion,
            "ocupado": ocupado,
            "usuario_id": pres.get("usuario_id") if pres else None,
            "username": pres.get("username") if pres else None,
            "medico_nombre": pres.get("medico_nombre") if pres else None,
            "connected_at": pres.get("connected_at_hora") if pres else None,
            "minutos_conectado": pres.get("minutos_conectado") if pres else None,
            "llamados_hoy": audit.get("llamados_hoy", 0),
            "ultimo_llamado_hora": audit.get("ultimo_llamado_hora"),
        }
        sede_entry = sedes_map.setdefault(
            sede.id,
            {"sede_id": sede.id, "sede_nombre": sede.nombre, "salas": {}},
        )
        salas_entry = sede_entry["salas"].setdefault(
            sala.id,
            {"sala_id": sala.id, "sala_nombre": sala.nombre, "consultorios": []},
        )
        salas_entry["consultorios"].append(consultorio_out)

    sedes_out = []
    for sede in sorted(sedes_map.values(), key=lambda s: s["sede_nombre"]):
        salas_list = [s for s in sorted(sede["salas"].values(), key=lambda x: x["sala_nombre"])]
        sedes_out.append(
            {
                "sede_id": sede["sede_id"],
                "sede_nombre": sede["sede_nombre"],
                "salas": salas_list,
            }
        )

    medicos_conectados = len(snapshot_presence())

    return {
        "actualizado_en": now.isoformat(),
        "totales": {
            "total_consultorios": total,
            "ocupados": ocupados,
            "libres": total - ocupados,
            "medicos_conectados": medicos_conectados,
        },
        "sedes": sedes_out,
    }


def touch_presence_from_call(db: Session, user: Usuario, consultorio: Consultorio) -> None:
    sala = consultorio.sala
    if not sala:
        loaded = (
            db.query(Consultorio)
            .options(joinedload(Consultorio.sala))
            .filter(Consultorio.id == consultorio.id)
            .first()
        )
        if not loaded:
            return
        consultorio = loaded
        sala = consultorio.sala
    if not sala:
        return
    touch_presence(
        db,
        user,
        sede_id=sala.sede_id,
        sala_id=sala.id,
        consultorio_id=consultorio.id,
    )