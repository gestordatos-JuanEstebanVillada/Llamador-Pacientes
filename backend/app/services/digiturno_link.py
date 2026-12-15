"""Enlace automático LLAMADOR_LLAMADAS <-> DIGITURNO_TURNOS (sin romper llamados médicos)."""

import logging

from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.models.entities import DigiturnoTurno
from app.services.agenda_service import today_bogota
from app.services.audit_service import now_bogota

logger = logging.getLogger(__name__)

_ESTADOS_VINCULABLES = (
    "ESPERA_MEDICO",
    "EN_ESPERA_FACTURACION",
    "LLAMADO_FACTURACION",
    "EN_ATENCION_FACTURACION",
)

_CEDULA_POR_NOMBRE_CITA_SQL = """
SELECT DISTINCT TRIM(c.citcar) AS cedula
FROM cncit c
LEFT JOIN abpac p ON c.citcar = p.pacide
WHERE TRUNC(TO_DATE(TRIM(c.citfci), 'DD/MM/RR')) = TO_DATE(:fecha_hoy, 'YYYY-MM-DD')
  AND UPPER(TRIM(REPLACE(
        COALESCE(p.pacnom, '') || ' ' ||
        COALESCE(p.pacno2, '') || ' ' ||
        COALESCE(p.pacap1, '') || ' ' ||
        COALESCE(p.pacap2, ''),
    '  ', ' '))) = UPPER(TRIM(:nombre))
  AND c.citcar IS NOT NULL
FETCH FIRST 1 ROW ONLY
"""

_CEDULA_POR_NOMBRE_ABPAC_SQL = """
SELECT TRIM(p.pacide) AS cedula
FROM abpac p
WHERE UPPER(TRIM(REPLACE(
        COALESCE(p.pacnom, '') || ' ' ||
        COALESCE(p.pacno2, '') || ' ' ||
        COALESCE(p.pacap1, '') || ' ' ||
        COALESCE(p.pacap2, ''),
    '  ', ' '))) = UPPER(TRIM(:nombre))
AND ROWNUM = 1
"""


def _resolver_cedula_por_nombre(db: Session, paciente_nombre: str) -> str | None:
    nombre = (paciente_nombre or "").strip()
    if not nombre:
        return None
    day = today_bogota()
    row = db.execute(
        text(_CEDULA_POR_NOMBRE_CITA_SQL),
        {"fecha_hoy": day.strftime("%Y-%m-%d"), "nombre": nombre},
    ).mappings().first()
    if row and row.get("cedula"):
        return str(row["cedula"]).strip()
    row = db.execute(
        text(_CEDULA_POR_NOMBRE_ABPAC_SQL),
        {"nombre": nombre},
    ).mappings().first()
    if row and row.get("cedula"):
        return str(row["cedula"]).strip()
    return None


def link_medico_call_created(
    db: Session,
    *,
    llamada_id: int,
    medico_id: int | None,
    paciente_nombre: str,
) -> None:
    try:
        cedula = _resolver_cedula_por_nombre(db, paciente_nombre)
        if not cedula:
            return
        cedula_key = cedula.replace(" ", "")
        day = today_bogota()
        turno = (
            db.query(DigiturnoTurno)
            .filter(
                DigiturnoTurno.fecha_operacion == day,
                DigiturnoTurno.estado.in_(_ESTADOS_VINCULABLES),
            )
            .filter(
                func.replace(func.trim(DigiturnoTurno.paciente_cedula), " ", "") == cedula_key
            )
            .order_by(DigiturnoTurno.fecha_recepcion.desc())
            .first()
        )
        if not turno:
            return
        now = now_bogota()
        turno.llamada_medica_id = llamada_id
        turno.medico_id = medico_id
        turno.estado = "LLAMADO_MEDICO"
        turno.fecha_llamado_medico = now
        if turno.fecha_fin_fact is None:
            turno.fecha_fin_fact = now
        db.commit()
        try:
            from app.services.digiturno_trazabilidad_cache import invalidate_trazabilidad_cache

            invalidate_trazabilidad_cache()
        except Exception:
            logger.debug("invalidate_trazabilidad_cache tras llamado médico", exc_info=True)
    except Exception:
        logger.exception("Digiturno: error al vincular llamado médico %s", llamada_id)
        db.rollback()


def link_medico_call_finished(db: Session, llamada_id: int) -> None:
    try:
        now = now_bogota()
        turnos = (
            db.query(DigiturnoTurno)
            .filter(
                DigiturnoTurno.llamada_medica_id == llamada_id,
                DigiturnoTurno.estado == "LLAMADO_MEDICO",
            )
            .all()
        )
        if not turnos:
            return
        for turno in turnos:
            turno.estado = "FINALIZADO"
            turno.fecha_finalizacion = now
        db.commit()
        try:
            from app.services.digiturno_trazabilidad_cache import invalidate_trazabilidad_cache

            invalidate_trazabilidad_cache()
        except Exception:
            logger.debug("invalidate_trazabilidad_cache tras finalizar llamado", exc_info=True)
    except Exception:
        logger.exception("Digiturno: error al finalizar turno para llamada %s", llamada_id)
        db.rollback()