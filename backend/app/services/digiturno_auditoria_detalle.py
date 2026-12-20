"""Textos de auditoría DIGITURNO (emisión y atención en ventanilla)."""

from __future__ import annotations

import logging

from sqlalchemy.orm import Session

from app.auth.roles import es_rol_autorizaciones
from app.models.entities import DigiturnoTurno, Sala, Sede
from app.services.digiturno_service import _ventanilla_etiqueta
from app.utils.digiturno_cedula import cedula_para_respuesta_api, es_cedula_sin_registro_almacenada
from app.utils.timezone import ensure_bogota_naive, sec_between_nonneg

logger = logging.getLogger(__name__)

ACCION_INICIAR_ATENCION = "INICIAR_ATENCION"
ACCION_FINALIZAR_FACTURACION = "FINALIZAR_FACTURACION"
ACCION_FINALIZAR_AUTORIZACION = "FINALIZAR_AUTORIZACION"


def _fmt_duracion(sec: int | None) -> str:
    if sec is None:
        return "—"
    s = max(0, int(sec))
    h, rem = divmod(s, 3600)
    m, ss = divmod(rem, 60)
    if h > 0:
        return f"{h:02d}:{m:02d}:{ss:02d}"
    return f"{m:02d}:{ss:02d}"


def _cedula_fragment(turno: DigiturnoTurno) -> str:
    if es_cedula_sin_registro_almacenada(turno.paciente_cedula):
        return "sin cédula"
    c = cedula_para_respuesta_api(turno.paciente_cedula)
    return f"cédula {c}" if c else "sin cédula"


def _resolver_sede_sala_nombres(
    db: Session,
    sede_id: int | None,
    sala_id: int | None,
    *,
    turno_id: int | None = None,
    contexto: str = "DIGITURNO",
) -> tuple[str | None, str | None]:
    """Nombres legibles; sede desde argumento o desde la fila de sala."""
    sala_nombre: str | None = None
    sede_nombre: str | None = None
    effective_sede_id = sede_id

    if sala_id:
        sala = db.query(Sala).filter(Sala.id == sala_id).first()
        if sala and (sala.nombre or "").strip():
            sala_nombre = sala.nombre.strip()
        if sala and effective_sede_id is None:
            effective_sede_id = sala.sede_id
        if sala_id and not sala_nombre:
            logger.warning(
                "%s: piso/sala id=%s sin nombre legible (turno=%s)",
                contexto,
                sala_id,
                turno_id,
            )

    if effective_sede_id:
        sede = db.query(Sede).filter(Sede.id == effective_sede_id).first()
        if sede and (sede.nombre or "").strip():
            sede_nombre = sede.nombre.strip()
        else:
            logger.warning(
                "%s: sede id=%s sin nombre legible (turno=%s)",
                contexto,
                effective_sede_id,
                turno_id,
            )

    return sede_nombre, sala_nombre


def _nombres_sede_sala(db: Session, turno: DigiturnoTurno) -> tuple[str | None, str | None]:
    return _resolver_sede_sala_nombres(
        db, turno.sede_id, turno.sala_id, turno_id=turno.id
    )


def _partes_ubicacion(
    db: Session,
    turno: DigiturnoTurno,
    *,
    enviada_a_sala: bool = False,
) -> list[str]:
    sede_nombre, sala_nombre = _nombres_sede_sala(db, turno)
    partes: list[str] = []
    if sede_nombre:
        partes.append(f"sede {sede_nombre}")
    vent = _ventanilla_etiqueta(turno.ventanilla)
    if vent:
        partes.append(vent)
    if sala_nombre:
        if enviada_a_sala:
            partes.append(f"enviada a piso/sala {sala_nombre}")
        else:
            partes.append(f"piso/sala {sala_nombre}")
    return partes


def _espera_hasta_inicio_seg(turno: DigiturnoTurno) -> int | None:
    inicio = ensure_bogota_naive(turno.fecha_inicio_fact)
    if inicio is None:
        return None
    ref = ensure_bogota_naive(turno.fecha_llamado_fact) or ensure_bogota_naive(
        turno.fecha_recepcion
    )
    return sec_between_nonneg(inicio, ref)


def accion_finalizar_atencion(rol: str | None) -> str:
    if es_rol_autorizaciones(rol):
        return ACCION_FINALIZAR_AUTORIZACION
    return ACCION_FINALIZAR_FACTURACION


def detalle_emitir_ficha(
    db: Session,
    turno: DigiturnoTurno,
    *,
    sede_id: int | None = None,
    sala_id: int | None = None,
) -> str:
    """EMITIR_FICHA: usa IDs del body de emisión cuando se pasan (POST /turnos)."""
    sid = sede_id if sede_id is not None else turno.sede_id
    salid = sala_id if sala_id is not None else turno.sala_id
    sede_nombre, sala_nombre = _resolver_sede_sala_nombres(
        db,
        sid,
        salid,
        turno_id=turno.id,
        contexto="Auditoría EMITIR_FICHA",
    )
    partes = [f"Ficha {turno.codigo_ficha}", _cedula_fragment(turno)]
    if sala_nombre:
        partes.append(f"piso/sala destino: {sala_nombre}")
    elif salid:
        logger.warning(
            "Auditoría EMITIR_FICHA: sin piso/sala destino en detalle sala_id=%s turno=%s",
            salid,
            turno.id,
        )
    if sede_nombre:
        partes.append(f"sede: {sede_nombre}")
    elif sid:
        logger.warning(
            "Auditoría EMITIR_FICHA: sin sede en detalle sede_id=%s turno=%s",
            sid,
            turno.id,
        )
    return " · ".join(partes)


def detalle_iniciar_atencion(db: Session, turno: DigiturnoTurno) -> str:
    partes = [f"Ficha {turno.codigo_ficha}", _cedula_fragment(turno)]
    partes.extend(_partes_ubicacion(db, turno))
    espera = _espera_hasta_inicio_seg(turno)
    if espera is not None:
        partes.append(f"espera {_fmt_duracion(espera)}")
    return " · ".join(partes)


def detalle_finalizar_atencion(db: Session, turno: DigiturnoTurno) -> str:
    partes = [f"Ficha {turno.codigo_ficha}", _cedula_fragment(turno)]
    partes.extend(_partes_ubicacion(db, turno))
    atencion = sec_between_nonneg(turno.fecha_fin_fact, turno.fecha_inicio_fact)
    if atencion is not None:
        partes.append(f"atención {_fmt_duracion(atencion)}")
    espera = _espera_hasta_inicio_seg(turno)
    if espera is not None:
        partes.append(f"espera previa {_fmt_duracion(espera)}")
    ciclo = sec_between_nonneg(turno.fecha_fin_fact, turno.fecha_recepcion)
    if ciclo is not None:
        partes.append(f"ciclo total {_fmt_duracion(ciclo)}")
    return " · ".join(partes)