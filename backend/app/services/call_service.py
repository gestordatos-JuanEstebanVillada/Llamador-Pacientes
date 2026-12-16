from datetime import datetime, timedelta, timezone

from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.models.entities import Consultorio, Llamada, Pantalla, Sala
from app.services.digiturno_link import link_medico_call_finished
from app.utils.timezone import day_bounds_utc_naive, today_bogota

settings = get_settings()


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _finalize_active_calls_for_sala(db: Session, sala_id: int, now: datetime) -> tuple[int, list[int]]:
    active = (
        db.query(Llamada)
        .join(Consultorio, Llamada.consultorio_id == Consultorio.id)
        .filter(Consultorio.sala_id == sala_id, Llamada.estado == "ACTIVA")
        .all()
    )
    finalized_ids: list[int] = []
    for call in active:
        call.estado = "FINALIZADA"
        call.fecha_finalizacion = now
        finalized_ids.append(call.id)
    return len(active), finalized_ids


def clear_active_calls_for_sala(db: Session, sala_id: int) -> int:
    """Finaliza todas las llamadas ACTIVA de la sala (sin DELETE)."""
    now = _utcnow()
    count, llamada_ids = _finalize_active_calls_for_sala(db, sala_id, now)
    if count:
        db.commit()
        for llamada_id in llamada_ids:
            link_medico_call_finished(db, llamada_id)
    return count


PENDING_RECOVERY_MINUTES = 30


def get_pending_calls_for_sala(db: Session, sala_id: int) -> list[Llamada]:
    """Llamadas ACTIVA no expiradas o creadas en los últimos 30 minutos (FIFO)."""
    finalize_expired_active_calls_for_sala(db, sala_id)
    now = _utcnow()
    cutoff = now - timedelta(minutes=PENDING_RECOVERY_MINUTES)
    return (
        db.query(Llamada)
        .join(Consultorio, Llamada.consultorio_id == Consultorio.id)
        .options(
            joinedload(Llamada.consultorio).joinedload(Consultorio.sala).joinedload(Sala.sede),
        )
        .filter(
            Consultorio.sala_id == sala_id,
            Llamada.estado == "ACTIVA",
            or_(Llamada.fecha_expiracion > now, Llamada.fecha_llamada >= cutoff),
        )
        .order_by(Llamada.fecha_llamada.asc())
        .all()
    )


def finalize_expired_active_calls_for_sala(db: Session, sala_id: int) -> None:
    now = _utcnow()
    expired = (
        db.query(Llamada)
        .join(Consultorio, Llamada.consultorio_id == Consultorio.id)
        .filter(
            Consultorio.sala_id == sala_id,
            Llamada.estado == "ACTIVA",
            Llamada.fecha_expiracion <= now,
        )
        .all()
    )
    changed = False
    llamada_ids: list[int] = []
    for call in expired:
        call.estado = "FINALIZADA"
        call.fecha_finalizacion = now
        llamada_ids.append(call.id)
        changed = True
    if changed:
        db.commit()
        for llamada_id in llamada_ids:
            link_medico_call_finished(db, llamada_id)


def get_current_call_for_sala(db: Session, sala_id: int) -> Llamada | None:
    finalize_expired_active_calls_for_sala(db, sala_id)
    now = _utcnow()
    return (
        db.query(Llamada)
        .join(Consultorio, Llamada.consultorio_id == Consultorio.id)
        .options(
            joinedload(Llamada.consultorio).joinedload(Consultorio.sala).joinedload(Sala.sede),
        )
        .filter(
            Consultorio.sala_id == sala_id,
            Llamada.estado == "ACTIVA",
            Llamada.fecha_expiracion > now,
        )
        .order_by(Llamada.fecha_llamada.desc())
        .first()
    )


def resolve_pantalla_for_consultorio(db: Session, consultorio_id: int) -> tuple[Pantalla, Consultorio]:
    consultorio = (
        db.query(Consultorio)
        .options(joinedload(Consultorio.sala).joinedload(Sala.pantalla))
        .filter(Consultorio.id == consultorio_id, Consultorio.activo == 1)
        .first()
    )
    if not consultorio:
        raise ValueError("Consultorio no encontrado o inactivo")
    sala = consultorio.sala
    if not sala or sala.activo != 1:
        raise ValueError("Sala inactiva")
    pantalla = sala.pantalla if sala else None
    if not pantalla or pantalla.activo != 1:
        pantalla = (
            db.query(Pantalla)
            .filter(Pantalla.activo == 1)
            .order_by(Pantalla.id)
            .first()
        )
    if not pantalla:
        raise ValueError(
            "No hay pantalla activa registrada. Registre al menos una pantalla en el panel admin."
        )
    return pantalla, consultorio


def create_patient_call(
    db: Session,
    consultorio_id: int,
    paciente_nombre: str,
    medico_id: int | None,
) -> Llamada:
    pantalla, consultorio = resolve_pantalla_for_consultorio(db, consultorio_id)
    sala_id = consultorio.sala_id
    now = _utcnow()
    ttl = timedelta(seconds=settings.call_ttl_seconds)

    _count, llamadas_finalizadas = _finalize_active_calls_for_sala(db, sala_id, now)

    llamada = Llamada(
        pantalla_id=pantalla.id,
        consultorio_id=consultorio.id,
        medico_id=medico_id,
        paciente_nombre=paciente_nombre.strip(),
        estado="ACTIVA",
        fecha_llamada=now,
        fecha_expiracion=now + ttl,
    )
    db.add(llamada)
    db.commit()
    db.refresh(llamada)
    for llamada_id in llamadas_finalizadas:
        link_medico_call_finished(db, llamada_id)
    return llamada


def llamada_to_historial_dict(llamada: Llamada) -> dict:
    consultorio = llamada.consultorio
    sala = consultorio.sala if consultorio else None
    sede = sala.sede if sala else None
    return {
        "call_id": llamada.id,
        "paciente_nombre": llamada.paciente_nombre,
        "consultorio_numero": consultorio.numero if consultorio else "",
        "sala_nombre": sala.nombre if sala else "",
        "sede_nombre": sede.nombre if sede else "",
        "fecha_llamada": llamada.fecha_llamada,
        "fecha_expiracion": llamada.fecha_expiracion,
    }


def historial_dict_to_ws_payload(item: dict) -> dict:
    fl = item["fecha_llamada"]
    fe = item["fecha_expiracion"]
    return {
        "type": "patient_call",
        "call_id": item["call_id"],
        "paciente_nombre": item["paciente_nombre"],
        "consultorio_numero": item["consultorio_numero"],
        "sala_nombre": item.get("sala_nombre") or "",
        "sede_nombre": item.get("sede_nombre") or "",
        "sala_id": item.get("sala_id"),
        "fecha_llamada": fl.isoformat() if isinstance(fl, datetime) else fl,
        "fecha_expiracion": fe.isoformat() if isinstance(fe, datetime) else fe,
        "play_audio": False,
    }


def obtener_ultimos_llamados_medicos_sala(
    db: Session,
    sala_id: int,
    limit: int = 30,
) -> list[dict]:
    """Llamados médicos del día (America/Bogota), más reciente primero, deduplicados por paciente+consultorio."""
    day = today_bogota()
    start_utc, end_utc = day_bounds_utc_naive(day)
    fetch_limit = max(limit * 4, limit)
    rows = (
        db.query(Llamada)
        .join(Consultorio, Llamada.consultorio_id == Consultorio.id)
        .options(
            joinedload(Llamada.consultorio).joinedload(Consultorio.sala).joinedload(Sala.sede),
        )
        .filter(
            Consultorio.sala_id == sala_id,
            Llamada.fecha_llamada >= start_utc,
            Llamada.fecha_llamada < end_utc,
        )
        .order_by(Llamada.fecha_llamada.desc())
        .limit(fetch_limit)
        .all()
    )
    seen: set[str] = set()
    out: list[dict] = []
    for llamada in rows:
        consultorio = llamada.consultorio
        numero = (consultorio.numero if consultorio else "") or ""
        nombre = (llamada.paciente_nombre or "").strip().upper()
        dedupe_key = f"{nombre}|{str(numero).strip().upper()}"
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)
        out.append(llamada_to_historial_dict(llamada))
        if len(out) >= limit:
            break
    return out


def obtener_ultimos_llamados_medicos_sala_ws(
    db: Session,
    sala_id: int,
    limit: int = 30,
) -> list[dict]:
    return [historial_dict_to_ws_payload(row) for row in obtener_ultimos_llamados_medicos_sala(db, sala_id, limit)]


def call_to_ws_payload(llamada: Llamada) -> dict:
    consultorio = llamada.consultorio
    sala = consultorio.sala if consultorio else None
    sede = sala.sede if sala else None
    return {
        "type": "patient_call",
        "call_id": llamada.id,
        "paciente_nombre": llamada.paciente_nombre,
        "consultorio_numero": consultorio.numero if consultorio else "",
        "sala_nombre": sala.nombre if sala else "",
        "sede_nombre": sede.nombre if sede else "",
        "sala_id": sala.id if sala else None,
        "fecha_llamada": llamada.fecha_llamada.isoformat(),
        "fecha_expiracion": llamada.fecha_expiracion.isoformat(),
        "play_audio": True,
    }
