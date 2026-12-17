"""Puestos de recepción (misma tabla DIGITURNO_VENTANILLAS, prefijo REC: en NUMERO)."""

from __future__ import annotations

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.entities import (
    DigiturnoLetraAtencion,
    DigiturnoTurno,
    DigiturnoVentanilla,
    DigiturnoVentanillaLetra,
    Sala,
    Sede,
    Usuario,
)
from app.services.digiturno_service import (
    _bool_to_int,
    _letra_mini,
    letras_asignadas_ventanilla,
    now_bogota,
)
from app.services.digiturno_ventanilla_kind import (
    display_puesto_nombre,
    is_recepcion_numero,
    recepcion_numero_sql_like,
    to_recepcion_storage_numero,
)

CANONICAL_SALA_RECEPCION_NOMBRE = "Recepción sala"


def _recepcion_query(db: Session):
    return db.query(DigiturnoVentanilla).filter(
        func.upper(func.trim(DigiturnoVentanilla.numero)).like(recepcion_numero_sql_like())
    )


def _assert_recepcion_row(row: DigiturnoVentanilla | None) -> DigiturnoVentanilla:
    if not row or not is_recepcion_numero(row.numero):
        raise LookupError("Puesto de recepción no encontrado")
    return row


def list_recepciones(
    db: Session,
    sala_id: int | None,
    sede_id: int | None,
    solo_activas: bool | None,
    *,
    include_letras: bool = False,
) -> list[dict]:
    q = (
        db.query(DigiturnoVentanilla, Usuario.username)
        .join(Sala, DigiturnoVentanilla.sala_id == Sala.id)
        .join(Sede, Sala.sede_id == Sede.id)
        .filter(Sala.activo == 1, Sede.activo == 1)
        .filter(func.upper(func.trim(DigiturnoVentanilla.numero)).like(recepcion_numero_sql_like()))
        .outerjoin(Usuario, DigiturnoVentanilla.usuario_actual_id == Usuario.id)
    )
    if sala_id:
        q = q.filter(DigiturnoVentanilla.sala_id == sala_id)
    if sede_id:
        q = q.filter(Sala.sede_id == sede_id)
    if solo_activas:
        q = q.filter(DigiturnoVentanilla.activo == 1)
    q = q.order_by(DigiturnoVentanilla.sala_id, DigiturnoVentanilla.numero)
    out: list[dict] = []
    for vent, username in q.all():
        usuario = (username or "").strip() or None
        item = {
            "id": vent.id,
            "sala_id": vent.sala_id,
            "nombre": display_puesto_nombre(vent.numero),
            "numero": display_puesto_nombre(vent.numero),
            "descripcion": vent.descripcion,
            "activo": bool(vent.activo),
            "fecha_creacion": vent.fecha_creacion,
            "usuario_actual_username": usuario,
            "ocupada": usuario is not None,
        }
        if include_letras:
            item["letras_asignadas"] = letras_asignadas_ventanilla(db, vent.id)
        out.append(item)
    return out


def create_recepcion(db: Session, sala_id: int, nombre: str, activo: bool) -> DigiturnoVentanilla:
    nombre_limpio = (nombre or "").strip()
    if not nombre_limpio:
        raise ValueError("El nombre del puesto es obligatorio")
    storage_num = to_recepcion_storage_numero(nombre_limpio)
    sala_ok = (
        db.query(Sala.id)
        .join(Sede, Sala.sede_id == Sede.id)
        .filter(Sala.id == sala_id, Sala.activo == 1, Sede.activo == 1)
        .first()
    )
    if not sala_ok:
        raise ValueError("La sala no existe, está inactiva o pertenece a una sede inactiva")
    dup = (
        db.query(DigiturnoVentanilla.id)
        .filter(
            DigiturnoVentanilla.sala_id == sala_id,
            func.upper(func.trim(DigiturnoVentanilla.numero)) == storage_num.upper(),
        )
        .first()
    )
    if dup:
        raise ValueError(f"Ya existe un puesto de recepción '{nombre_limpio}' en esa sala/piso.")
    row = DigiturnoVentanilla(
        sala_id=sala_id,
        numero=storage_num,
        descripcion=None,
        activo=_bool_to_int(activo),
        fecha_creacion=now_bogota(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def update_recepcion(
    db: Session,
    row_id: int,
    *,
    sala_id: int | None = None,
    nombre: str | None = None,
    activo: bool | None = None,
) -> DigiturnoVentanilla | None:
    row = _recepcion_query(db).filter(DigiturnoVentanilla.id == row_id).first()
    if not row:
        return None
    target_sala_id = sala_id if sala_id is not None else row.sala_id
    target_storage = (
        to_recepcion_storage_numero(nombre) if nombre is not None else (row.numero or "").strip()
    )
    if sala_id is not None and sala_id != row.sala_id:
        sala_ok = (
            db.query(Sala.id)
            .join(Sede, Sala.sede_id == Sede.id)
            .filter(Sala.id == sala_id, Sala.activo == 1, Sede.activo == 1)
            .first()
        )
        if not sala_ok:
            raise ValueError("La sala/piso seleccionado no existe o está inactivo.")
    dup = (
        db.query(DigiturnoVentanilla.id)
        .filter(
            DigiturnoVentanilla.sala_id == target_sala_id,
            DigiturnoVentanilla.id != row_id,
            func.upper(func.trim(DigiturnoVentanilla.numero)) == target_storage.upper(),
        )
        .first()
    )
    if dup:
        raise ValueError("Ya existe otro puesto con ese nombre en la misma sala/piso.")
    if sala_id is not None:
        row.sala_id = target_sala_id
    if nombre is not None:
        row.numero = target_storage
    if activo is not None:
        row.activo = _bool_to_int(activo)
    db.commit()
    db.refresh(row)
    return row


def delete_recepcion(db: Session, row_id: int) -> bool:
    row = _recepcion_query(db).filter(DigiturnoVentanilla.id == row_id).first()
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
            "No se puede eliminar este puesto porque tiene turnos asociados como ventanilla. "
            "Desactívalo en su lugar."
        )
    db.query(DigiturnoVentanillaLetra).filter(DigiturnoVentanillaLetra.ventanilla_id == row_id).delete()
    db.delete(row)
    db.commit()
    return True


def get_or_create_canonical_recepcion_for_sala(db: Session, sala_id: int) -> DigiturnoVentanilla:
    storage = to_recepcion_storage_numero(CANONICAL_SALA_RECEPCION_NOMBRE)
    row = (
        _recepcion_query(db)
        .filter(
            DigiturnoVentanilla.sala_id == sala_id,
            func.upper(func.trim(DigiturnoVentanilla.numero)) == storage.upper(),
        )
        .first()
    )
    if row:
        return row
    return create_recepcion(db, sala_id, CANONICAL_SALA_RECEPCION_NOMBRE, True)


def union_letras_activas_sala(db: Session, sala_id: int) -> list[dict]:
    puestos = list_recepciones(
        db, sala_id=sala_id, sede_id=None, solo_activas=True, include_letras=True
    )
    seen: dict[int, dict] = {}
    for p in puestos:
        for mini in p.get("letras_asignadas") or []:
            seen[int(mini["id"])] = mini
    return sorted(seen.values(), key=lambda x: (x.get("letra") or "").upper())


def letras_disponibles_recepcion_sala(db: Session, sede_id: int, sala_id: int) -> dict:
    sala = (
        db.query(Sala)
        .filter(Sala.id == sala_id, Sala.sede_id == sede_id, Sala.activo == 1)
        .first()
    )
    if not sala:
        raise ValueError("Sala o piso destino no válido para la sede seleccionada")
    letras = union_letras_activas_sala(db, sala_id)
    return {
        "sede_id": sede_id,
        "sala_id": sala_id,
        "letras": letras,
        "sin_asignacion": len(letras) == 0,
    }


def asignar_letra_sala_destino(db: Session, sala_id: int, letra_id: int) -> DigiturnoVentanilla:
    vent = get_or_create_canonical_recepcion_for_sala(db, sala_id)
    return asignar_letras_recepcion(db, vent.id, letra_id=letra_id)


def quitar_letra_sala_destino(db: Session, sala_id: int, letra_id: int) -> None:
    puestos = (
        _recepcion_query(db)
        .filter(DigiturnoVentanilla.sala_id == sala_id, DigiturnoVentanilla.activo == 1)
        .all()
    )
    removed = False
    for puesto in puestos:
        deleted = (
            db.query(DigiturnoVentanillaLetra)
            .filter(
                DigiturnoVentanillaLetra.ventanilla_id == puesto.id,
                DigiturnoVentanillaLetra.letra_id == letra_id,
            )
            .delete()
        )
        if deleted:
            removed = True
    if not removed:
        raise LookupError("Letra no asignada en esta sala")
    db.commit()


def limpiar_letras_sala_destino(db: Session, sala_id: int) -> None:
    puestos = (
        _recepcion_query(db)
        .filter(DigiturnoVentanilla.sala_id == sala_id, DigiturnoVentanilla.activo == 1)
        .all()
    )
    for puesto in puestos:
        db.query(DigiturnoVentanillaLetra).filter(
            DigiturnoVentanillaLetra.ventanilla_id == puesto.id
        ).delete()
    db.commit()


def sync_letras_sala_destino(db: Session, sala_id: int, letra_ids: list[int]) -> DigiturnoVentanilla:
    vent = get_or_create_canonical_recepcion_for_sala(db, sala_id)
    limpiar_letras_sala_destino(db, sala_id)
    return sync_letras_recepcion(db, vent.id, letra_ids)


def get_asignacion_recepciones(db: Session, sede_id: int, sala_id: int) -> dict:
    del sede_id
    letras = (
        db.query(DigiturnoLetraAtencion)
        .filter(DigiturnoLetraAtencion.activo == 1)
        .order_by(DigiturnoLetraAtencion.letra.asc())
        .all()
    )
    puestos = (
        _recepcion_query(db)
        .filter(DigiturnoVentanilla.sala_id == sala_id, DigiturnoVentanilla.activo == 1)
        .all()
    )
    puestos.sort(key=lambda v: display_puesto_nombre(v.numero).lower())
    return {
        "letras_catalogo": [_letra_mini(l) for l in letras],
        "recepciones": [
            {
                "id": v.id,
                "numero": display_puesto_nombre(v.numero),
                "nombre": display_puesto_nombre(v.numero),
                "descripcion": v.descripcion,
                "letras_asignadas": letras_asignadas_ventanilla(db, v.id),
            }
            for v in puestos
        ],
    }


def get_recepcion_operativa(db: Session, sede_id: int, sala_id: int) -> dict:
    puestos = list_recepciones(db, sala_id=sala_id, sede_id=sede_id, solo_activas=True, include_letras=True)
    return {"sede_id": sede_id, "sala_id": sala_id, "puestos": puestos}


def asignar_letras_recepcion(
    db: Session,
    recepcion_id: int,
    *,
    letra_id: int | None = None,
    letra_ids: list[int] | None = None,
) -> DigiturnoVentanilla:
    from app.services import digiturno_service as svc

    vent = _assert_recepcion_row(db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == recepcion_id).first())
    return svc.asignar_letras_ventanilla(
        db, vent.id, letra_id=letra_id, letra_ids=letra_ids, expect="recepcion"
    )


def quitar_letra_recepcion(db: Session, recepcion_id: int, letra_id: int) -> DigiturnoVentanilla:
    from app.services import digiturno_service as svc

    _assert_recepcion_row(db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == recepcion_id).first())
    return svc.quitar_letra_ventanilla(db, recepcion_id, letra_id, expect="recepcion")


def limpiar_letras_recepcion(db: Session, recepcion_id: int) -> DigiturnoVentanilla:
    from app.services import digiturno_service as svc

    _assert_recepcion_row(db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == recepcion_id).first())
    return svc.limpiar_letras_ventanilla(db, recepcion_id, expect="recepcion")


def sync_letras_recepcion(db: Session, recepcion_id: int, letra_ids: list[int]) -> DigiturnoVentanilla:
    vent = _assert_recepcion_row(db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == recepcion_id).first())
    ids = list(dict.fromkeys(letra_ids))
    for lid in ids:
        letra = db.query(DigiturnoLetraAtencion).filter(DigiturnoLetraAtencion.id == lid).first()
        if not letra or letra.activo != 1:
            raise ValueError(f"Letra id {lid} no válida")
    db.query(DigiturnoVentanillaLetra).filter(DigiturnoVentanillaLetra.ventanilla_id == vent.id).delete()
    now = now_bogota()
    for lid in ids:
        db.add(
            DigiturnoVentanillaLetra(
                ventanilla_id=vent.id,
                letra_id=lid,
                activo=1,
                fecha_creacion=now,
            )
        )
    db.commit()
    db.refresh(vent)
    return vent


def ocupar_recepcion_puesto(db: Session, recepcion_id: int, user_id: int) -> DigiturnoVentanilla:
    from app.services import digiturno_service as svc

    _assert_recepcion_row(db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == recepcion_id).first())
    vent, _, _prev = svc.ocupar_puesto(db, recepcion_id, user_id, expect="recepcion")
    return vent


def liberar_recepcion_puesto(db: Session, recepcion_id: int, user_id: int) -> DigiturnoVentanilla:
    from app.services import digiturno_service as svc

    _assert_recepcion_row(db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == recepcion_id).first())
    return svc.liberar_ventanilla(db, recepcion_id, user_id)