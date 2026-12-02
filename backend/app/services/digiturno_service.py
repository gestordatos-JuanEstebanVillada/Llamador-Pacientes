from __future__ import annotations

import time
from datetime import date, datetime, timedelta
from uuid import uuid4

from sqlalchemy import func, or_, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.entities import (
    DigiturnoLetraAtencion,
    DigiturnoPrioridad,
    DigiturnoTurno,
    DigiturnoVentanilla,
    DigiturnoVentanillaLetra,
    Pantalla,
    Sala,
    Sede,
    Usuario,
)
from app.services.agenda_service import today_bogota
from app.services.audit_service import now_bogota
from app.utils.timezone import naive_bogota_to_aware

_ESTADOS_TURNO_ACTIVO_VENTANILLA = ("LLAMADO_FACTURACION", "EN_ATENCION_FACTURACION")


class TurnoActivoEnVentanillaError(Exception):
    """La ventanilla ya tiene un turno en atención o llamado."""

    def __init__(self, message: str, turno: DigiturnoTurno | None = None) -> None:
        super().__init__(message)
        self.turno = turno


def _turno_activo_en_ventanilla(db: Session, ventanilla_id: int) -> DigiturnoTurno | None:
    fecha_op = fecha_operacion_hoy()
    row = (
        db.query(DigiturnoTurno)
        .filter(
            DigiturnoTurno.ventanilla_id == ventanilla_id,
            DigiturnoTurno.fecha_operacion == fecha_op,
            DigiturnoTurno.estado.in_(_ESTADOS_TURNO_ACTIVO_VENTANILLA),
        )
        .order_by(DigiturnoTurno.id.desc())
        .first()
    )
    if not row:
        return None
    return _load_turno(db, row.id)


def get_turno_activo_ventanilla(db: Session, ventanilla_id: int) -> DigiturnoTurno | None:
    return _turno_activo_en_ventanilla(db, ventanilla_id)


def liberar_turnos_atrapados_ventanilla(
    db: Session,
    ventanilla_id: int,
    *,
    turno_id: int | None = None,
) -> list[DigiturnoTurno]:
    """Pasa turnos atrapados a ESPERA_MEDICO con marcas de tiempo completadas."""
    fecha_op = fecha_operacion_hoy()
    q = (
        db.query(DigiturnoTurno)
        .filter(
            DigiturnoTurno.ventanilla_id == ventanilla_id,
            DigiturnoTurno.fecha_operacion == fecha_op,
            DigiturnoTurno.estado.in_(_ESTADOS_TURNO_ACTIVO_VENTANILLA),
        )
        .order_by(DigiturnoTurno.id.desc())
    )
    if turno_id is not None:
        q = q.filter(DigiturnoTurno.id == turno_id)
    rows = q.all()
    if not rows:
        return []
    now = now_bogota()
    for turno in rows:
        if turno.fecha_llamado_fact is None:
            turno.fecha_llamado_fact = now
        if turno.fecha_inicio_fact is None:
            turno.fecha_inicio_fact = now
        turno.fecha_fin_fact = now
        turno.estado = "ESPERA_MEDICO"
        turno.fecha_expiracion_tv = None
    db.commit()
    loaded: list[DigiturnoTurno] = []
    for row in rows:
        t = _load_turno(db, row.id)
        if t:
            loaded.append(t)
    return loaded


def _assert_ventanilla_puede_llamar(
    db: Session, ventanilla_id: int, *, except_turno_id: int | None = None
) -> None:
    activo = _turno_activo_en_ventanilla(db, ventanilla_id)
    if activo and (except_turno_id is None or activo.id != except_turno_id):
        raise TurnoActivoEnVentanillaError(
            "Ya tienes un turno activo. Debes finalizarlo antes de llamar otro paciente.",
            activo,
        )

TV_EXPIRY_SECONDS = 45
MAX_FICHA_RETRIES = 3

_ESTADOS_FINALES = ("FINALIZADO", "NO_PRESENTADO", "ANULADO")


def fecha_operacion_hoy() -> date:
    return today_bogota()


def _bool_to_int(value: bool) -> int:
    return 1 if value else 0


def _activo_filter(q, model, solo_activas: bool | None):
    if solo_activas:
        return q.filter(model.activo == 1)
    return q


def _minutos_desde(inicio: datetime | None, fin: datetime | None = None) -> float | None:
    if not inicio:
        return None
    end = fin or now_bogota()
    return max(0.0, (end - inicio).total_seconds() / 60.0)


def turno_to_dict(turno: DigiturnoTurno, *, now: datetime | None = None) -> dict:
    ref = now or now_bogota()
    minutos = None
    if turno.estado == "EN_ESPERA_FACTURACION":
        minutos = _minutos_desde(turno.fecha_recepcion, ref)
    letra = turno.letra
    prio = turno.prioridad
    vent = turno.ventanilla
    return {
        "id": turno.id,
        "sede_id": turno.sede_id,
        "sala_id": turno.sala_id,
        "letra_id": turno.letra_id,
        "prioridad_id": turno.prioridad_id,
        "fecha_operacion": turno.fecha_operacion,
        "numero_ficha": turno.numero_ficha,
        "codigo_ficha": turno.codigo_ficha,
        "paciente_cedula": turno.paciente_cedula,
        "paciente_nombre": turno.paciente_nombre,
        "ventanilla_id": turno.ventanilla_id,
        "estado": turno.estado,
        "fecha_recepcion": naive_bogota_to_aware(turno.fecha_recepcion),
        "fecha_llamado_fact": (
            naive_bogota_to_aware(turno.fecha_llamado_fact) if turno.fecha_llamado_fact else None
        ),
        "fecha_expiracion_tv": (
            naive_bogota_to_aware(turno.fecha_expiracion_tv) if turno.fecha_expiracion_tv else None
        ),
        "fecha_inicio_fact": (
            naive_bogota_to_aware(turno.fecha_inicio_fact) if turno.fecha_inicio_fact else None
        ),
        "fecha_fin_fact": naive_bogota_to_aware(turno.fecha_fin_fact) if turno.fecha_fin_fact else None,
        "prioridad_nombre": prio.nombre if prio else "",
        "letra": letra.letra if letra else "",
        "nombre_eps": letra.nombre_eps if letra else "",
        "ventanilla_numero": vent.numero if vent else None,
        "minutos_espera": minutos,
        "observaciones": turno.observaciones,
    }


def _load_turno(db: Session, turno_id: int) -> DigiturnoTurno | None:
    return (
        db.query(DigiturnoTurno)
        .options(
            joinedload(DigiturnoTurno.letra),
            joinedload(DigiturnoTurno.prioridad),
            joinedload(DigiturnoTurno.ventanilla),
        )
        .filter(DigiturnoTurno.id == turno_id)
        .first()
    )


def _next_numero_ficha(
    db: Session, sede_id: int, letra_id: int, fecha_op: date
) -> int:
    current = (
        db.query(func.max(DigiturnoTurno.numero_ficha))
        .filter(
            DigiturnoTurno.sede_id == sede_id,
            DigiturnoTurno.letra_id == letra_id,
            DigiturnoTurno.fecha_operacion == fecha_op,
        )
        .scalar()
    )
    return int(current or 0) + 1


def _es_prioridad_preferencial(prioridad: DigiturnoPrioridad) -> bool:
    return prioridad.nivel_prioridad < 99 and prioridad.nombre.strip().lower() != "general"


def _codigo_ficha(letra: str, numero: int, prioridad: DigiturnoPrioridad | None = None) -> str:
    letra_base = letra.strip().upper().replace(" ", "")
    if prioridad is not None and _es_prioridad_preferencial(prioridad):
        return f"{letra_base}P{numero}"
    return f"{letra_base}{numero}"


# --- Catálogos ---


def list_prioridades(db: Session, solo_activas: bool | None) -> list[DigiturnoPrioridad]:
    q = db.query(DigiturnoPrioridad)
    q = _activo_filter(q, DigiturnoPrioridad, bool(solo_activas))
    return q.order_by(DigiturnoPrioridad.nivel_prioridad.asc(), DigiturnoPrioridad.id.asc()).all()


def create_prioridad(db: Session, nombre: str, nivel: int, activo: bool) -> DigiturnoPrioridad:
    row = DigiturnoPrioridad(
        nombre=nombre.strip(),
        nivel_prioridad=nivel,
        activo=_bool_to_int(activo),
        fecha_creacion=now_bogota(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def update_prioridad(db: Session, row_id: int, **kwargs) -> DigiturnoPrioridad | None:
    row = db.query(DigiturnoPrioridad).filter(DigiturnoPrioridad.id == row_id).first()
    if not row:
        return None
    if "nombre" in kwargs and kwargs["nombre"] is not None:
        nombre = kwargs["nombre"].strip()
        if not nombre:
            raise ValueError("El nombre de la prioridad no puede estar vacío")
        nombre_norm = nombre.upper()
        clash = (
            db.query(DigiturnoPrioridad)
            .filter(
                func.upper(func.trim(DigiturnoPrioridad.nombre)) == nombre_norm,
                DigiturnoPrioridad.id != row_id,
            )
            .first()
        )
        if clash:
            raise ValueError(f"Ya existe otra prioridad con el nombre '{nombre}'.")
        row.nombre = nombre
    if "nivel_prioridad" in kwargs and kwargs["nivel_prioridad"] is not None:
        row.nivel_prioridad = kwargs["nivel_prioridad"]
    if "activo" in kwargs and kwargs["activo"] is not None:
        row.activo = _bool_to_int(kwargs["activo"])
    db.commit()
    db.refresh(row)
    return row


def delete_prioridad(db: Session, row_id: int) -> DigiturnoPrioridad | None:
    row = db.query(DigiturnoPrioridad).filter(DigiturnoPrioridad.id == row_id).first()
    if not row:
        return None
    tiene = (
        db.query(func.count(DigiturnoTurno.id))
        .filter(DigiturnoTurno.prioridad_id == row_id)
        .scalar()
        or 0
    )
    if tiene > 0:
        raise ValueError(
            "No se puede eliminar esta prioridad porque ya tiene turnos registrados en el historial. "
            "Puedes editarla o desactivarla."
        )
    db.delete(row)
    db.commit()
    return row


def list_letras(
    db: Session, sede_id: int | None, solo_activas: bool | None
) -> list[dict]:
    del sede_id  # catálogo global; parámetro conservado solo por compatibilidad de API
    q = db.query(DigiturnoLetraAtencion, Sede.nombre.label("sede_nombre")).outerjoin(
        Sede, DigiturnoLetraAtencion.sede_id == Sede.id
    )
    if solo_activas:
        q = q.filter(DigiturnoLetraAtencion.activo == 1)
    q = q.order_by(DigiturnoLetraAtencion.letra.asc())
    out: list[dict] = []
    for letra, sede_nombre in q.all():
        out.append(
            {
                "id": letra.id,
                "sede_id": letra.sede_id,
                "letra": letra.letra,
                "nombre_eps": letra.nombre_eps,
                "activo": bool(letra.activo),
                "fecha_creacion": letra.fecha_creacion,
                "sede_nombre": sede_nombre or "",
            }
        )
    return out


def create_letra(db: Session, letra: str, nombre_eps: str, activo: bool) -> DigiturnoLetraAtencion:
    letra_norm = letra.strip().upper().replace(" ", "")
    exists = (
        db.query(DigiturnoLetraAtencion)
        .filter(func.upper(func.trim(DigiturnoLetraAtencion.letra)) == letra_norm)
        .first()
    )
    if exists:
        raise ValueError("Ya existe una letra con ese código")
    row = DigiturnoLetraAtencion(
        sede_id=None,
        letra=letra_norm,
        nombre_eps=nombre_eps.strip(),
        activo=_bool_to_int(activo),
        fecha_creacion=now_bogota(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def update_letra(db: Session, row_id: int, **kwargs) -> DigiturnoLetraAtencion | None:
    row = db.query(DigiturnoLetraAtencion).filter(DigiturnoLetraAtencion.id == row_id).first()
    if not row:
        return None
    if "nombre_eps" in kwargs and kwargs["nombre_eps"] is not None:
        row.nombre_eps = kwargs["nombre_eps"].strip()
    if "activo" in kwargs and kwargs["activo"] is not None:
        row.activo = _bool_to_int(kwargs["activo"])
    if "letra" in kwargs and kwargs["letra"] is not None:
        letra_norm = kwargs["letra"].strip().upper().replace(" ", "")
        if not letra_norm:
            raise ValueError("El código de letra no puede estar vacío")
        if len(letra_norm) > 10:
            raise ValueError("El código de letra no puede superar 10 caracteres")
        clash = (
            db.query(DigiturnoLetraAtencion)
            .filter(
                func.upper(func.trim(DigiturnoLetraAtencion.letra)) == letra_norm,
                DigiturnoLetraAtencion.id != row_id,
            )
            .first()
        )
        if clash:
            raise ValueError(f"Ya existe otra letra con el código '{letra_norm}'.")
        row.letra = letra_norm
    db.commit()
    db.refresh(row)
    return row


def letra_out_dict(db: Session, row: DigiturnoLetraAtencion) -> dict:
    sede_nombre = ""
    if row.sede_id:
        sede = db.query(Sede).filter(Sede.id == row.sede_id).first()
        sede_nombre = sede.nombre if sede else ""
    return {
        "id": row.id,
        "sede_id": row.sede_id,
        "letra": row.letra,
        "nombre_eps": row.nombre_eps,
        "activo": bool(row.activo),
        "fecha_creacion": row.fecha_creacion,
        "sede_nombre": sede_nombre,
    }


def delete_letra(db: Session, row_id: int) -> DigiturnoLetraAtencion | None:
    row = db.query(DigiturnoLetraAtencion).filter(DigiturnoLetraAtencion.id == row_id).first()
    if not row:
        return None
    turnos = (
        db.query(func.count(DigiturnoTurno.id)).filter(DigiturnoTurno.letra_id == row_id).scalar() or 0
    )
    if turnos > 0:
        raise ValueError(
            "No se puede eliminar esta letra porque ya tiene turnos registrados en el historial. "
            "Puedes editarla o desactivarla."
        )
    db.query(DigiturnoVentanillaLetra).filter(DigiturnoVentanillaLetra.letra_id == row_id).delete()
    db.delete(row)
    db.commit()
    return row


def list_ventanillas(
    db: Session, sala_id: int | None, sede_id: int | None, solo_activas: bool | None
) -> list[dict]:
    q = (
        db.query(DigiturnoVentanilla, Usuario.username)
        .join(Sala, DigiturnoVentanilla.sala_id == Sala.id)
        .join(Sede, Sala.sede_id == Sede.id)
        .filter(Sala.activo == 1, Sede.activo == 1)
        .outerjoin(Usuario, DigiturnoVentanilla.usuario_actual_id == Usuario.id)
    )
    if sala_id:
        q = q.filter(DigiturnoVentanilla.sala_id == sala_id)
    if sede_id:
        q = q.filter(Sala.sede_id == sede_id)
    if solo_activas:
        q = q.filter(DigiturnoVentanilla.activo == 1)
    q = q.order_by(DigiturnoVentanilla.sala_id, DigiturnoVentanilla.numero)
    out = []
    for vent, username in q.all():
        out.append(
            {
                "id": vent.id,
                "sala_id": vent.sala_id,
                "numero": vent.numero,
                "descripcion": vent.descripcion,
                "activo": bool(vent.activo),
                "fecha_creacion": vent.fecha_creacion,
                "usuario_actual_username": username,
            }
        )
    return out


def create_ventanilla(
    db: Session, sala_id: int, numero: str, descripcion: str | None, activo: bool
) -> DigiturnoVentanilla:
    sala_ok = (
        db.query(Sala.id)
        .join(Sede, Sala.sede_id == Sede.id)
        .filter(Sala.id == sala_id, Sala.activo == 1, Sede.activo == 1)
        .first()
    )
    if not sala_ok:
        raise ValueError("La sala no existe, está inactiva o pertenece a una sede inactiva")
    row = DigiturnoVentanilla(
        sala_id=sala_id,
        numero=numero.strip(),
        descripcion=(descripcion or "").strip() or None,
        activo=_bool_to_int(activo),
        fecha_creacion=now_bogota(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def update_ventanilla(
    db: Session,
    row_id: int,
    *,
    sala_id: int | None = None,
    numero: str | None = None,
    descripcion: str | None = None,
    activo: bool | None = None,
) -> DigiturnoVentanilla | None:
    row = db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == row_id).first()
    if not row:
        return None

    target_sala_id = sala_id if sala_id is not None else row.sala_id
    target_numero = numero.strip() if numero is not None else (row.numero or "").strip()

    if sala_id is not None and sala_id != row.sala_id:
        sala_ok = (
            db.query(Sala.id)
            .join(Sede, Sala.sede_id == Sede.id)
            .filter(Sala.id == sala_id, Sala.activo == 1, Sede.activo == 1)
            .first()
        )
        if not sala_ok:
            raise ValueError("La sala/piso seleccionado no existe o está inactivo.")
        if row.usuario_actual_id is not None or _turno_activo_en_ventanilla(db, row_id):
            raise ValueError(
                "No puedes cambiar de sala/piso una ventanilla mientras tenga un facturador o turno activo."
            )

    numero_norm = target_numero.upper()
    dup = (
        db.query(DigiturnoVentanilla.id)
        .filter(
            DigiturnoVentanilla.sala_id == target_sala_id,
            DigiturnoVentanilla.id != row_id,
            func.upper(func.trim(DigiturnoVentanilla.numero)) == numero_norm,
        )
        .first()
    )
    if dup:
        raise ValueError(f"Ya existe una ventanilla con el número '{target_numero}' en esa sala/piso.")

    if sala_id is not None:
        row.sala_id = target_sala_id
    if numero is not None:
        row.numero = target_numero
    if descripcion is not None:
        row.descripcion = (descripcion or "").strip() or None
    if activo is not None:
        row.activo = _bool_to_int(activo)

    db.commit()
    db.refresh(row)
    return row


def delete_ventanilla(db: Session, row_id: int) -> bool:
    row = db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == row_id).first()
    if not row:
        return False
    tiene = (
        db.query(func.count(DigiturnoTurno.id))
        .filter(DigiturnoTurno.ventanilla_id == row_id)
        .scalar()
        or 0
    )
    if tiene:
        raise ValueError(
            "No se puede eliminar esta ventanilla porque ya tiene turnos en el historial. "
            "Puedes editarla o desactivarla."
        )
    db.delete(row)
    db.commit()
    return True


# --- Turnos ---


def emitir_turno(
    db: Session,
    *,
    sede_id: int,
    sala_id: int,
    letra_id: int,
    prioridad_id: int,
    paciente_cedula: str,
    paciente_nombre: str | None,
    observaciones: str | None,
    recepcionista_id: int,
) -> DigiturnoTurno:
    letra = db.query(DigiturnoLetraAtencion).filter(DigiturnoLetraAtencion.id == letra_id).first()
    if not letra or letra.activo != 1:
        raise ValueError("Letra de atención no válida")
    prioridad = db.query(DigiturnoPrioridad).filter(DigiturnoPrioridad.id == prioridad_id).first()
    if not prioridad or prioridad.activo != 1:
        raise ValueError("Prioridad no válida")
    fecha_op = fecha_operacion_hoy()
    now = now_bogota()
    cedula = paciente_cedula.strip()
    last_error: Exception | None = None
    for _ in range(MAX_FICHA_RETRIES):
        try:
            numero = _next_numero_ficha(db, sede_id, letra_id, fecha_op)
            codigo = _codigo_ficha(letra.letra, numero, prioridad)
            turno = DigiturnoTurno(
                sede_id=sede_id,
                sala_id=sala_id,
                letra_id=letra_id,
                prioridad_id=prioridad_id,
                fecha_operacion=fecha_op,
                numero_ficha=numero,
                codigo_ficha=codigo,
                paciente_cedula=cedula,
                paciente_nombre=(paciente_nombre or "").strip() or None,
                estado="EN_ESPERA_FACTURACION",
                fecha_recepcion=now,
                recepcionista_id=recepcionista_id,
                observaciones=(observaciones or "").strip() or None,
            )
            db.add(turno)
            db.commit()
            db.refresh(turno)
            return _load_turno(db, turno.id)  # type: ignore[return-value]
        except IntegrityError as exc:
            db.rollback()
            last_error = exc
            continue
    raise ValueError("No se pudo generar el consecutivo de ficha") from last_error


def list_turnos_hoy(
    db: Session,
    *,
    sede_id: int | None = None,
    sala_id: int | None = None,
    estado: str | None = None,
    busqueda: str | None = None,
) -> list[dict]:
    fecha_op = fecha_operacion_hoy()
    q = (
        db.query(DigiturnoTurno)
        .options(
            joinedload(DigiturnoTurno.letra),
            joinedload(DigiturnoTurno.prioridad),
            joinedload(DigiturnoTurno.ventanilla),
        )
        .filter(DigiturnoTurno.fecha_operacion == fecha_op)
    )
    if sede_id:
        q = q.filter(DigiturnoTurno.sede_id == sede_id)
    if sala_id:
        q = q.filter(DigiturnoTurno.sala_id == sala_id)
    if estado:
        q = q.filter(DigiturnoTurno.estado == estado)
    if busqueda:
        term = f"%{busqueda.strip().upper()}%"
        q = q.filter(
            or_(
                func.upper(DigiturnoTurno.paciente_cedula).like(term),
                func.upper(DigiturnoTurno.codigo_ficha).like(term),
                func.upper(func.coalesce(DigiturnoTurno.paciente_nombre, "")).like(term),
            )
        )
    rows = q.order_by(DigiturnoTurno.id.desc()).all()
    now = now_bogota()
    return [turno_to_dict(r, now=now) for r in rows]


def _letra_mini(letra: DigiturnoLetraAtencion) -> dict:
    return {"id": letra.id, "letra": letra.letra, "nombre_eps": letra.nombre_eps}


def letras_asignadas_ventanilla(db: Session, ventanilla_id: int) -> list[dict]:
    rows = (
        db.query(DigiturnoVentanillaLetra, DigiturnoLetraAtencion)
        .join(
            DigiturnoLetraAtencion,
            DigiturnoVentanillaLetra.letra_id == DigiturnoLetraAtencion.id,
        )
        .filter(
            DigiturnoVentanillaLetra.ventanilla_id == ventanilla_id,
            DigiturnoVentanillaLetra.activo == 1,
            DigiturnoLetraAtencion.activo == 1,
        )
        .order_by(DigiturnoLetraAtencion.letra.asc())
        .all()
    )
    return [_letra_mini(letra) for _, letra in rows]


def letra_ids_asignadas_ventanilla(db: Session, ventanilla_id: int) -> list[int]:
    return [x["id"] for x in letras_asignadas_ventanilla(db, ventanilla_id)]


def _validar_turno_para_ventanilla(db: Session, turno: DigiturnoTurno, ventanilla_id: int) -> None:
    if turno.ventanilla_id == ventanilla_id:
        return
    letra_ids = letra_ids_asignadas_ventanilla(db, ventanilla_id)
    if turno.letra_id not in letra_ids:
        raise ValueError("Esta ficha no corresponde a las letras asignadas a su ventanilla")


def _ventanilla_sort_key(v: DigiturnoVentanilla) -> tuple[int, str]:
    import re

    raw = (v.numero or "").strip()
    match = re.match(r"^(\d+)", raw)
    return (int(match.group(1)) if match else 9999, raw)


def get_asignacion_ventanillas_resumen(db: Session, sede_id: int | None = None) -> dict:
    sedes_q = db.query(Sede).filter(Sede.activo == 1)
    if sede_id is not None:
        sedes_q = sedes_q.filter(Sede.id == sede_id)
    sedes = sedes_q.order_by(Sede.nombre.asc()).all()

    empty_totales = {
        "total_sedes": 0,
        "total_salas": 0,
        "total_ventanillas": 0,
        "ventanillas_configuradas": 0,
        "ventanillas_pendientes": 0,
        "total_letras_activas": int(
            db.query(func.count(DigiturnoLetraAtencion.id))
            .filter(DigiturnoLetraAtencion.activo == 1)
            .scalar()
            or 0
        ),
    }
    if not sedes:
        return {"totales": empty_totales, "sedes": []}

    sede_ids = [s.id for s in sedes]
    salas = (
        db.query(Sala)
        .filter(Sala.activo == 1, Sala.sede_id.in_(sede_ids))
        .order_by(Sala.sede_id.asc(), Sala.nombre.asc())
        .all()
    )
    sala_ids = [s.id for s in salas]
    ventanillas: list[DigiturnoVentanilla] = []
    if sala_ids:
        ventanillas = (
            db.query(DigiturnoVentanilla)
            .filter(DigiturnoVentanilla.activo == 1, DigiturnoVentanilla.sala_id.in_(sala_ids))
            .all()
        )

    letras_por_vent: dict[int, list[dict]] = {v.id: [] for v in ventanillas}
    if ventanillas:
        vent_ids = [v.id for v in ventanillas]
        rows = (
            db.query(DigiturnoVentanillaLetra, DigiturnoLetraAtencion)
            .join(
                DigiturnoLetraAtencion,
                DigiturnoVentanillaLetra.letra_id == DigiturnoLetraAtencion.id,
            )
            .filter(
                DigiturnoVentanillaLetra.ventanilla_id.in_(vent_ids),
                DigiturnoVentanillaLetra.activo == 1,
                DigiturnoLetraAtencion.activo == 1,
            )
            .order_by(DigiturnoLetraAtencion.letra.asc())
            .all()
        )
        for vl, letra in rows:
            letras_por_vent.setdefault(vl.ventanilla_id, []).append(_letra_mini(letra))

    total_letras_activas = int(
        db.query(func.count(DigiturnoLetraAtencion.id))
        .filter(DigiturnoLetraAtencion.activo == 1)
        .scalar()
        or 0
    )
    configuradas = sum(1 for v in ventanillas if letras_por_vent.get(v.id))
    total_v = len(ventanillas)

    salas_by_sede: dict[int, list[Sala]] = {}
    for sala in salas:
        salas_by_sede.setdefault(sala.sede_id, []).append(sala)
    vents_by_sala: dict[int, list[DigiturnoVentanilla]] = {}
    for vent in ventanillas:
        vents_by_sala.setdefault(vent.sala_id, []).append(vent)

    sedes_out: list[dict] = []
    for sede in sedes:
        sede_vent_count = 0
        salas_out: list[dict] = []
        for sala in salas_by_sede.get(sede.id, []):
            vs = vents_by_sala.get(sala.id, [])
            vs.sort(key=_ventanilla_sort_key)
            ventanilla_rows = [
                {
                    "id": v.id,
                    "numero": v.numero,
                    "descripcion": v.descripcion,
                    "letras": letras_por_vent.get(v.id, []),
                }
                for v in vs
            ]
            salas_out.append(
                {
                    "sala_id": sala.id,
                    "sala_nombre": sala.nombre,
                    "total_ventanillas": len(vs),
                    "ventanillas": ventanilla_rows,
                }
            )
            sede_vent_count += len(vs)
        sedes_out.append(
            {
                "sede_id": sede.id,
                "sede_nombre": sede.nombre,
                "total_ventanillas": sede_vent_count,
                "salas": salas_out,
            }
        )

    return {
        "totales": {
            "total_sedes": len(sedes),
            "total_salas": len(salas),
            "total_ventanillas": total_v,
            "ventanillas_configuradas": configuradas,
            "ventanillas_pendientes": total_v - configuradas,
            "total_letras_activas": total_letras_activas,
        },
        "sedes": sedes_out,
    }


def get_asignacion_ventanillas(db: Session, sede_id: int, sala_id: int) -> dict:
    del sede_id  # ventanillas por sala; letras son catálogo global
    letras = (
        db.query(DigiturnoLetraAtencion)
        .filter(DigiturnoLetraAtencion.activo == 1)
        .order_by(DigiturnoLetraAtencion.letra.asc())
        .all()
    )
    ventanillas = (
        db.query(DigiturnoVentanilla)
        .filter(DigiturnoVentanilla.sala_id == sala_id, DigiturnoVentanilla.activo == 1)
        .all()
    )

    ventanillas.sort(key=_ventanilla_sort_key)
    return {
        "letras_catalogo": [_letra_mini(l) for l in letras],
        "ventanillas": [
            {
                "id": v.id,
                "numero": v.numero,
                "descripcion": v.descripcion,
                "letras_asignadas": letras_asignadas_ventanilla(db, v.id),
            }
            for v in ventanillas
        ],
    }


def asignar_letras_ventanilla(
    db: Session,
    ventanilla_id: int,
    *,
    letra_id: int | None = None,
    letra_ids: list[int] | None = None,
) -> DigiturnoVentanilla:
    ids: list[int] = []
    if letra_id is not None:
        ids = [letra_id]
    elif letra_ids:
        ids = list(letra_ids)
    else:
        raise ValueError("Indique letra_id o letra_ids")
    vent = db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == ventanilla_id).first()
    if not vent:
        raise LookupError("Ventanilla no encontrada")
    for lid in ids:
        letra = db.query(DigiturnoLetraAtencion).filter(DigiturnoLetraAtencion.id == lid).first()
        if not letra or letra.activo != 1:
            raise ValueError(f"Letra id {lid} no válida")
        existing = (
            db.query(DigiturnoVentanillaLetra)
            .filter(
                DigiturnoVentanillaLetra.ventanilla_id == ventanilla_id,
                DigiturnoVentanillaLetra.letra_id == lid,
            )
            .first()
        )
        if existing:
            existing.activo = 1
        else:
            db.add(
                DigiturnoVentanillaLetra(
                    ventanilla_id=ventanilla_id,
                    letra_id=lid,
                    activo=1,
                    fecha_creacion=now_bogota(),
                )
            )
    db.commit()
    db.refresh(vent)
    return vent


def quitar_letra_ventanilla(db: Session, ventanilla_id: int, letra_id: int) -> DigiturnoVentanilla:
    vent = db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == ventanilla_id).first()
    if not vent:
        raise LookupError("Ventanilla no encontrada")
    row = (
        db.query(DigiturnoVentanillaLetra)
        .filter(
            DigiturnoVentanillaLetra.ventanilla_id == ventanilla_id,
            DigiturnoVentanillaLetra.letra_id == letra_id,
        )
        .first()
    )
    if row:
        db.delete(row)
        db.commit()
    return vent


def limpiar_letras_ventanilla(db: Session, ventanilla_id: int) -> DigiturnoVentanilla:
    vent = db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == ventanilla_id).first()
    if not vent:
        raise LookupError("Ventanilla no encontrada")
    rows = (
        db.query(DigiturnoVentanillaLetra)
        .filter(DigiturnoVentanillaLetra.ventanilla_id == ventanilla_id)
        .all()
    )
    for row in rows:
        db.delete(row)
    db.commit()
    db.refresh(vent)
    return vent


def cola_facturacion(
    db: Session, sala_id: int, ventanilla_id: int | None = None
) -> dict:
    fecha_op = fecha_operacion_hoy()
    letras_info: list[dict] = []
    sin_letras = False
    q = (
        db.query(DigiturnoTurno)
        .join(DigiturnoPrioridad, DigiturnoTurno.prioridad_id == DigiturnoPrioridad.id)
        .options(
            joinedload(DigiturnoTurno.letra),
            joinedload(DigiturnoTurno.prioridad),
            joinedload(DigiturnoTurno.ventanilla),
        )
        .filter(
            DigiturnoTurno.sala_id == sala_id,
            DigiturnoTurno.fecha_operacion == fecha_op,
            DigiturnoTurno.estado == "EN_ESPERA_FACTURACION",
        )
    )
    if ventanilla_id is not None:
        letras_info = letras_asignadas_ventanilla(db, ventanilla_id)
        letra_ids = [x["id"] for x in letras_info]
        if not letra_ids:
            dirigidos = (
                db.query(DigiturnoTurno.id)
                .filter(
                    DigiturnoTurno.sala_id == sala_id,
                    DigiturnoTurno.fecha_operacion == fecha_op,
                    DigiturnoTurno.estado == "EN_ESPERA_FACTURACION",
                    DigiturnoTurno.ventanilla_id == ventanilla_id,
                )
                .count()
            )
            if dirigidos == 0:
                sin_letras = True
                return {
                    "turnos": [],
                    "letras_asignadas": [],
                    "sin_letras_asignadas": True,
                }
            q = q.filter(DigiturnoTurno.ventanilla_id == ventanilla_id)
        else:
            q = q.filter(
                or_(
                    DigiturnoTurno.letra_id.in_(letra_ids),
                    DigiturnoTurno.ventanilla_id == ventanilla_id,
                )
            )
    rows = (
        q.order_by(DigiturnoPrioridad.nivel_prioridad.asc(), DigiturnoTurno.fecha_recepcion.asc())
        .all()
    )
    now = now_bogota()
    return {
        "turnos": [turno_to_dict(r, now=now) for r in rows],
        "letras_asignadas": letras_info,
        "sin_letras_asignadas": sin_letras,
    }


def _primer_turno_cola(
    db: Session, sala_id: int, ventanilla_id: int | None = None
) -> DigiturnoTurno | None:
    items = cola_facturacion(db, sala_id, ventanilla_id)["turnos"]
    if not items:
        return None
    return _load_turno(db, items[0]["id"])


def reasignar_letra_turno(
    db: Session,
    turno_id: int,
    *,
    nueva_letra_id: int,
    nueva_prioridad_id: int | None,
) -> tuple[DigiturnoTurno, str]:
    turno = _load_turno(db, turno_id)
    if not turno:
        raise LookupError("Turno no encontrado")
    if turno.estado not in ("EN_ESPERA_FACTURACION", "LLAMADO_FACTURACION"):
        raise ValueError("El turno no permite reasignar letra en su estado actual")
    codigo_anterior = turno.codigo_ficha
    cedula = turno.paciente_cedula
    letra = db.query(DigiturnoLetraAtencion).filter(DigiturnoLetraAtencion.id == nueva_letra_id).first()
    if not letra or letra.activo != 1:
        raise ValueError("Letra no válida")
    if nueva_letra_id != turno.letra_id:
        fecha_op = turno.fecha_operacion
        for _ in range(MAX_FICHA_RETRIES):
            try:
                numero = _next_numero_ficha(db, turno.sede_id, nueva_letra_id, fecha_op)
                turno.letra_id = nueva_letra_id
                turno.numero_ficha = numero
                db.flush()
                break
            except IntegrityError:
                db.rollback()
                turno = _load_turno(db, turno_id)
                if not turno:
                    raise LookupError("Turno no encontrado")
        else:
            raise ValueError("No se pudo asignar nuevo consecutivo")
    if nueva_prioridad_id is not None:
        turno.prioridad_id = nueva_prioridad_id
    prio = (
        db.query(DigiturnoPrioridad).filter(DigiturnoPrioridad.id == turno.prioridad_id).first()
    )
    letra_actual = (
        db.query(DigiturnoLetraAtencion).filter(DigiturnoLetraAtencion.id == turno.letra_id).first()
    )
    if letra_actual and prio:
        turno.codigo_ficha = _codigo_ficha(letra_actual.letra, turno.numero_ficha, prio)
    if turno.estado == "LLAMADO_FACTURACION":
        turno.estado = "EN_ESPERA_FACTURACION"
        turno.ventanilla_id = None
        turno.facturador_id = None
        turno.fecha_expiracion_tv = None
    db.commit()
    turno = _load_turno(db, turno_id)
    assert turno
    return turno, codigo_anterior


def ocupar_ventanilla(db: Session, ventanilla_id: int, user_id: int) -> DigiturnoVentanilla:
    vent = db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == ventanilla_id).first()
    if not vent or vent.activo != 1:
        raise ValueError("Ventanilla no válida")
    if vent.usuario_actual_id and vent.usuario_actual_id != user_id:
        raise ValueError("La ventanilla está ocupada por otro usuario")
    db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.usuario_actual_id == user_id).update(
        {DigiturnoVentanilla.usuario_actual_id: None}
    )
    vent.usuario_actual_id = user_id
    db.commit()
    db.refresh(vent)
    return vent


def liberar_ventanilla(db: Session, ventanilla_id: int, user_id: int) -> DigiturnoVentanilla:
    vent = db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == ventanilla_id).first()
    if not vent:
        raise LookupError("Ventanilla no encontrada")
    if vent.usuario_actual_id and vent.usuario_actual_id != user_id:
        user = db.query(Usuario).filter(Usuario.id == user_id).first()
        if not user or user.rol not in ("ADMIN", "GESTOR"):
            raise ValueError("No puede liberar una ventanilla de otro usuario")
    vent.usuario_actual_id = None
    db.commit()
    db.refresh(vent)
    return vent


def _aplicar_llamado_facturacion(
    db: Session,
    turno: DigiturnoTurno,
    ventanilla: DigiturnoVentanilla,
    facturador_id: int,
) -> DigiturnoTurno:
    now = now_bogota()
    turno.estado = "LLAMADO_FACTURACION"
    turno.ventanilla_id = ventanilla.id
    turno.facturador_id = facturador_id
    turno.fecha_llamado_fact = now
    turno.fecha_expiracion_tv = now + timedelta(seconds=TV_EXPIRY_SECONDS)
    db.commit()
    return _load_turno(db, turno.id)  # type: ignore[return-value]


def llamar_siguiente(
    db: Session, ventanilla_id: int, facturador_id: int
) -> DigiturnoTurno:
    vent = db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == ventanilla_id).first()
    if not vent or vent.activo != 1:
        raise ValueError("Ventanilla no válida")
    _assert_ventanilla_puede_llamar(db, ventanilla_id)
    cola = cola_facturacion(db, vent.sala_id, ventanilla_id)
    if cola.get("sin_letras_asignadas"):
        raise ValueError(
            "Esta ventanilla no tiene letras/servicios asignados. Asígnalas en Administración -> Digiturno."
        )
    turno = _primer_turno_cola(db, vent.sala_id, ventanilla_id)
    if not turno:
        raise LookupError("No hay fichas en espera en esta sala")
    return _aplicar_llamado_facturacion(db, turno, vent, facturador_id)


def llamar_turno(db: Session, turno_id: int, ventanilla_id: int, facturador_id: int) -> DigiturnoTurno:
    turno = _load_turno(db, turno_id)
    if not turno:
        raise LookupError("Turno no encontrado")
    vent = db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == ventanilla_id).first()
    if not vent or vent.activo != 1:
        raise ValueError("Ventanilla no válida")
    rellamado_mismo_turno = (
        turno.estado == "LLAMADO_FACTURACION"
        and turno.ventanilla_id == ventanilla_id
        and turno.id == turno_id
    )
    if rellamado_mismo_turno:
        return _aplicar_llamado_facturacion(db, turno, vent, facturador_id)
    if turno.estado != "EN_ESPERA_FACTURACION":
        raise ValueError("La ficha no está en espera de facturación")
    _assert_ventanilla_puede_llamar(db, ventanilla_id)
    if turno.sala_id != vent.sala_id:
        raise ValueError("La ficha no pertenece a la sala de esta ventanilla")
    _validar_turno_para_ventanilla(db, turno, ventanilla_id)
    return _aplicar_llamado_facturacion(db, turno, vent, facturador_id)


def iniciar_atencion(db: Session, turno_id: int) -> DigiturnoTurno:
    turno = _load_turno(db, turno_id)
    if not turno:
        raise LookupError("Turno no encontrado")
    if turno.estado != "LLAMADO_FACTURACION":
        raise ValueError("Solo puede iniciar atención cuando el turno está llamado en TV")
    turno.estado = "EN_ATENCION_FACTURACION"
    turno.fecha_inicio_fact = now_bogota()
    db.commit()
    return _load_turno(db, turno_id)  # type: ignore[return-value]


def finalizar_facturacion(db: Session, turno_id: int) -> DigiturnoTurno:
    turno = _load_turno(db, turno_id)
    if not turno:
        raise LookupError("Turno no encontrado")
    if turno.estado != "EN_ATENCION_FACTURACION":
        raise ValueError("Debe iniciar atención antes de finalizar la facturación")
    now = now_bogota()
    turno.estado = "ESPERA_MEDICO"
    turno.fecha_fin_fact = now
    db.commit()
    return _load_turno(db, turno_id)  # type: ignore[return-value]


def marcar_no_presentado(db: Session, turno_id: int) -> DigiturnoTurno:
    turno = _load_turno(db, turno_id)
    if not turno:
        raise LookupError("Turno no encontrado")
    if turno.estado != "LLAMADO_FACTURACION":
        raise ValueError("No presentado solo aplica antes de iniciar atención")
    turno.estado = "NO_PRESENTADO"
    turno.fecha_finalizacion = now_bogota()
    turno.fecha_llamado_fact = None
    turno.fecha_expiracion_tv = None
    turno.ventanilla_id = None
    turno.facturador_id = None
    db.commit()
    return _load_turno(db, turno_id)  # type: ignore[return-value]


def anular_turno(db: Session, turno_id: int) -> DigiturnoTurno:
    turno = _load_turno(db, turno_id)
    if not turno:
        raise LookupError("Turno no encontrado")
    turno.estado = "ANULADO"
    turno.fecha_finalizacion = now_bogota()
    db.commit()
    return _load_turno(db, turno_id)  # type: ignore[return-value]


def reasignar_ventanilla_turno(
    db: Session, turno_id: int, nueva_ventanilla_id: int, facturador_id: int
) -> DigiturnoTurno:
    """Compatibilidad: reasigna llamando de nuevo en otra ventanilla (misma sala)."""
    turno = _load_turno(db, turno_id)
    if not turno:
        raise LookupError("Turno no encontrado")
    if turno.estado != "LLAMADO_FACTURACION":
        raise ValueError("Solo puede reasignar un turno llamado pendiente de atención")
    vent = (
        db.query(DigiturnoVentanilla)
        .filter(DigiturnoVentanilla.id == nueva_ventanilla_id, DigiturnoVentanilla.activo == 1)
        .first()
    )
    if not vent:
        raise ValueError("Ventanilla no válida")
    if vent.sala_id != turno.sala_id:
        raise ValueError("La ventanilla debe pertenecer a la sala del turno")
    turno.ventanilla_id = vent.id
    if vent.usuario_actual_id:
        turno.facturador_id = vent.usuario_actual_id
    else:
        turno.facturador_id = facturador_id
    return _aplicar_llamado_facturacion(db, turno, vent, turno.facturador_id or facturador_id)


def list_destinos_reasignacion(db: Session, sede_id: int) -> dict:
    sede = db.query(Sede).filter(Sede.id == sede_id, Sede.activo == 1).first()
    if not sede:
        raise LookupError("Sede no encontrada")
    salas = (
        db.query(Sala)
        .filter(Sala.sede_id == sede_id, Sala.activo == 1)
        .order_by(Sala.nombre)
        .all()
    )
    salas_out: list[dict] = []
    for sala in salas:
        vents = (
            db.query(DigiturnoVentanilla)
            .filter(DigiturnoVentanilla.sala_id == sala.id, DigiturnoVentanilla.activo == 1)
            .order_by(DigiturnoVentanilla.numero)
            .all()
        )
        salas_out.append(
            {
                "sala_id": sala.id,
                "sala_nombre": sala.nombre,
                "ventanillas": [
                    {
                        "id": v.id,
                        "numero": v.numero,
                        "descripcion": v.descripcion,
                    }
                    for v in vents
                ],
            }
        )
    return {"sede_id": sede_id, "sede_nombre": sede.nombre, "salas": salas_out}


def reasignar_turno_a_destino(
    db: Session,
    turno_id: int,
    *,
    sala_destino_id: int,
    ventanilla_destino_id: int | None,
) -> tuple[DigiturnoTurno, int]:
    """Devuelve (turno actualizado, sala_id_origen)."""
    turno = _load_turno(db, turno_id)
    if not turno:
        raise LookupError("Turno no encontrado")
    if turno.estado != "LLAMADO_FACTURACION":
        raise ValueError("Solo puede reasignar un turno llamado pendiente de atención")
    sala_dest = db.query(Sala).filter(Sala.id == sala_destino_id, Sala.activo == 1).first()
    if not sala_dest:
        raise ValueError("Piso o sala destino no válido")
    if sala_dest.sede_id != turno.sede_id:
        raise ValueError("El destino debe pertenecer a la misma sede del turno")
    sala_origen = turno.sala_id
    if ventanilla_destino_id is not None:
        vent = (
            db.query(DigiturnoVentanilla)
            .filter(
                DigiturnoVentanilla.id == ventanilla_destino_id,
                DigiturnoVentanilla.activo == 1,
                DigiturnoVentanilla.sala_id == sala_destino_id,
            )
            .first()
        )
        if not vent:
            raise ValueError("Ventanilla destino no válida")
        turno.ventanilla_id = vent.id
    else:
        turno.ventanilla_id = None
    turno.sala_id = sala_destino_id
    turno.estado = "EN_ESPERA_FACTURACION"
    turno.fecha_llamado_fact = None
    turno.fecha_expiracion_tv = None
    turno.facturador_id = None
    db.commit()
    loaded = _load_turno(db, turno_id)
    if not loaded:
        raise LookupError("Turno no encontrado")
    return loaded, sala_origen


def build_llamado_ws_payload(turno: DigiturnoTurno) -> dict:
    vent = turno.ventanilla
    exp = turno.fecha_expiracion_tv
    exp_iso = exp.isoformat() if isinstance(exp, datetime) else exp
    return {
        "type": "digiturno_llamado",
        "turno_id": turno.id,
        "codigo_ficha": turno.codigo_ficha,
        "ventanilla_numero": vent.numero if vent else "",
        "paciente_nombre": turno.paciente_nombre,
        "prioridad_nombre": turno.prioridad.nombre if turno.prioridad else "",
        "fecha_expiracion_tv": exp_iso,
        "sala_id": turno.sala_id,
        "event_id": str(uuid4()),
        "timestamp": int(time.time() * 1000),
    }


def cola_actualizada_payload(
    sala_id: int,
    *,
    action: str | None = None,
    codigo_ficha: str | None = None,
) -> dict:
    payload: dict = {"type": "digiturno_cola_actualizada", "sala_id": sala_id}
    if action:
        payload["action"] = action
    if codigo_ficha:
        payload["codigo_ficha"] = codigo_ficha
    return payload


def _resolve_sala_id_para_estado_digiturno(db: Session, identificador: str) -> int | None:
    """Resuelve sala activa por sala_id numérico (TV) o por código/id de pantalla."""
    from app.models.entities import Sala
    from app.services import pantalla_service as pant_svc

    raw = (identificador or "").strip()
    if raw.isdigit():
        sala_id = int(raw)
        if db.query(Sala).filter(Sala.id == sala_id, Sala.activo == 1).first():
            return sala_id
    pantallas = pant_svc.resolve_pantallas_by_identificador(db, identificador)
    if pantallas:
        return pantallas[0].sala_id
    return None


def pantalla_estado_digiturno(db: Session, identificador: str) -> dict:
    empty = {
        "modo_visualizacion": "LLAMADOR",
        "llamado_activo": None,
        "ultimos_llamados": [],
        "en_espera_count": 0,
    }
    sala_id = _resolve_sala_id_para_estado_digiturno(db, identificador)
    if sala_id is None:
        return empty
    now = now_bogota()
    fecha_op = fecha_operacion_hoy()
    llamado = (
        db.query(DigiturnoTurno)
        .options(
            joinedload(DigiturnoTurno.prioridad),
            joinedload(DigiturnoTurno.ventanilla),
        )
        .filter(
            DigiturnoTurno.sala_id == sala_id,
            DigiturnoTurno.fecha_operacion == fecha_op,
            DigiturnoTurno.estado == "LLAMADO_FACTURACION",
            DigiturnoTurno.fecha_expiracion_tv > now,
        )
        .order_by(DigiturnoTurno.fecha_llamado_fact.desc())
        .first()
    )
    llamado_out = None
    if llamado:
        llamado_out = {
            "turno_id": llamado.id,
            "codigo_ficha": llamado.codigo_ficha,
            "ventanilla_numero": llamado.ventanilla.numero if llamado.ventanilla else "",
            "paciente_nombre": llamado.paciente_nombre,
            "prioridad_nombre": llamado.prioridad.nombre if llamado.prioridad else "",
            "fecha_expiracion_tv": llamado.fecha_expiracion_tv,
        }
    ultimos = (
        db.query(DigiturnoTurno)
        .options(
            joinedload(DigiturnoTurno.prioridad),
            joinedload(DigiturnoTurno.ventanilla),
        )
        .filter(
            DigiturnoTurno.sala_id == sala_id,
            DigiturnoTurno.fecha_operacion == fecha_op,
            DigiturnoTurno.fecha_llamado_fact.isnot(None),
        )
        .order_by(DigiturnoTurno.fecha_llamado_fact.desc())
        .limit(5)
        .all()
    )
    ultimos_out = [
        {
            "codigo_ficha": t.codigo_ficha,
            "ventanilla_numero": t.ventanilla.numero if t.ventanilla else None,
            "paciente_nombre": t.paciente_nombre,
            "prioridad_nombre": t.prioridad.nombre if t.prioridad else "",
            "fecha_llamado_fact": t.fecha_llamado_fact,
        }
        for t in ultimos
    ]
    en_espera = (
        db.query(func.count(DigiturnoTurno.id))
        .filter(
            DigiturnoTurno.sala_id == sala_id,
            DigiturnoTurno.fecha_operacion == fecha_op,
            DigiturnoTurno.estado == "EN_ESPERA_FACTURACION",
        )
        .scalar()
        or 0
    )
    return {
        "modo_visualizacion": "LLAMADOR",
        "llamado_activo": llamado_out,
        "ultimos_llamados": ultimos_out,
        "en_espera_count": int(en_espera),
    }


_ESTADISTICAS_RESUMEN_SQL = """
SELECT
    COUNT(*) AS total_emitidos,
    SUM(CASE WHEN ESTADO IN ('ESPERA_MEDICO','LLAMADO_MEDICO','FINALIZADO') THEN 1 ELSE 0 END) AS total_facturados,
    SUM(CASE WHEN ESTADO IN ('LLAMADO_MEDICO','FINALIZADO') THEN 1 ELSE 0 END) AS total_medico,
    SUM(CASE WHEN ESTADO = 'NO_PRESENTADO' THEN 1 ELSE 0 END) AS total_no_presentado,
    SUM(CASE WHEN ESTADO = 'ANULADO' THEN 1 ELSE 0 END) AS total_anulados,
    AVG(CASE WHEN t.FECHA_LLAMADO_FACT IS NOT NULL AND t.FECHA_RECEPCION IS NOT NULL
        THEN (CAST(t.FECHA_LLAMADO_FACT AS DATE) - CAST(t.FECHA_RECEPCION AS DATE)) * 1440 END) AS prom_espera_llamado,
    AVG(CASE WHEN t.FECHA_FIN_FACT IS NOT NULL AND t.FECHA_INICIO_FACT IS NOT NULL
        THEN (CAST(t.FECHA_FIN_FACT AS DATE) - CAST(t.FECHA_INICIO_FACT AS DATE)) * 1440 END) AS prom_atencion_fact,
    AVG(CASE WHEN t.FECHA_LLAMADO_MEDICO IS NOT NULL AND t.FECHA_FIN_FACT IS NOT NULL
        THEN (CAST(t.FECHA_LLAMADO_MEDICO AS DATE) - CAST(t.FECHA_FIN_FACT AS DATE)) * 1440 END) AS prom_espera_medico,
    AVG(CASE WHEN t.FECHA_FINALIZACION IS NOT NULL AND t.FECHA_RECEPCION IS NOT NULL
        THEN (CAST(t.FECHA_FINALIZACION AS DATE) - CAST(t.FECHA_RECEPCION AS DATE)) * 1440 END) AS prom_ciclo
FROM DIGITURNO_TURNOS t
WHERE t.FECHA_OPERACION BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
  AND (:sede_id IS NULL OR t.SEDE_ID = :sede_id)
  AND (:sala_id IS NULL OR t.SALA_ID = :sala_id)
  AND (:letra_id IS NULL OR t.LETRA_ID = :letra_id)
"""


def estadisticas_digiturno(
    db: Session,
    fecha_inicio: date,
    fecha_fin: date,
    sede_id: int | None,
    sala_id: int | None,
    letra_id: int | None,
) -> dict:
    params = {
        "ini": fecha_inicio.strftime("%Y-%m-%d"),
        "fin": fecha_fin.strftime("%Y-%m-%d"),
        "sede_id": sede_id,
        "sala_id": sala_id,
        "letra_id": letra_id,
    }
    row = db.execute(text(_ESTADISTICAS_RESUMEN_SQL), params).mappings().first() or {}

    def _grp(sql: str) -> list[dict]:
        return [dict(r) for r in db.execute(text(sql), params).mappings().all()]

    por_letra = _grp(
        """
        SELECT l.LETRA AS etiqueta, l.NOMBRE_EPS AS detalle, COUNT(*) AS total
        FROM DIGITURNO_TURNOS t
        INNER JOIN DIGITURNO_LETRAS_ATENCION l ON l.ID = t.LETRA_ID
        WHERE t.FECHA_OPERACION BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
          AND (:sede_id IS NULL OR t.SEDE_ID = :sede_id)
          AND (:sala_id IS NULL OR t.SALA_ID = :sala_id)
          AND (:letra_id IS NULL OR t.LETRA_ID = :letra_id)
        GROUP BY l.LETRA, l.NOMBRE_EPS
        ORDER BY total DESC
        """
    )
    por_prioridad = _grp(
        """
        SELECT p.NOMBRE AS etiqueta, COUNT(*) AS total
        FROM DIGITURNO_TURNOS t
        INNER JOIN DIGITURNO_PRIORIDADES p ON p.ID = t.PRIORIDAD_ID
        WHERE t.FECHA_OPERACION BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
          AND (:sede_id IS NULL OR t.SEDE_ID = :sede_id)
          AND (:sala_id IS NULL OR t.SALA_ID = :sala_id)
          AND (:letra_id IS NULL OR t.LETRA_ID = :letra_id)
        GROUP BY p.NOMBRE
        ORDER BY total DESC
        """
    )
    por_ventanilla = _grp(
        """
        SELECT v.NUMERO AS etiqueta, COUNT(*) AS total
        FROM DIGITURNO_TURNOS t
        INNER JOIN DIGITURNO_VENTANILLAS v ON v.ID = t.VENTANILLA_ID
        WHERE t.FECHA_OPERACION BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
          AND (:sede_id IS NULL OR t.SEDE_ID = :sede_id)
          AND (:sala_id IS NULL OR t.SALA_ID = :sala_id)
          AND (:letra_id IS NULL OR t.LETRA_ID = :letra_id)
        GROUP BY v.NUMERO
        ORDER BY total DESC
        """
    )
    por_hora = _grp(
        """
        SELECT TO_CHAR(t.FECHA_RECEPCION, 'HH24') AS etiqueta, COUNT(*) AS total
        FROM DIGITURNO_TURNOS t
        WHERE t.FECHA_OPERACION BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
          AND (:sede_id IS NULL OR t.SEDE_ID = :sede_id)
          AND (:sala_id IS NULL OR t.SALA_ID = :sala_id)
          AND (:letra_id IS NULL OR t.LETRA_ID = :letra_id)
        GROUP BY TO_CHAR(t.FECHA_RECEPCION, 'HH24')
        ORDER BY etiqueta
        """
    )

    def _f(v):
        return float(v) if v is not None else None

    return {
        "fecha_inicio": fecha_inicio,
        "fecha_fin": fecha_fin,
        "total_emitidos": int(row.get("total_emitidos") or 0),
        "total_facturados": int(row.get("total_facturados") or 0),
        "total_medico": int(row.get("total_medico") or 0),
        "total_no_presentado": int(row.get("total_no_presentado") or 0),
        "total_anulados": int(row.get("total_anulados") or 0),
        "promedio_espera_recepcion_a_llamado_min": _f(row.get("prom_espera_llamado")),
        "promedio_atencion_facturacion_min": _f(row.get("prom_atencion_fact")),
        "promedio_espera_fact_a_medico_min": _f(row.get("prom_espera_medico")),
        "promedio_ciclo_total_min": _f(row.get("prom_ciclo")),
        "por_letra": por_letra,
        "por_prioridad": por_prioridad,
        "por_ventanilla": por_ventanilla,
        "por_hora": por_hora,
    }