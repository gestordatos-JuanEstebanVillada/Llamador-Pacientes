"""Tareas posteriores al llamado médico (no bloquean la respuesta HTTP)."""

import logging

from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.entities import Usuario
from app.services.audit_service import registrar_auditoria
from app.services.digiturno_link import link_medico_call_created

logger = logging.getLogger(__name__)


def run_link_medico_call_background(
    llamada_id: int,
    medico_id: int | None,
    paciente_nombre: str,
) -> None:
    db = SessionLocal()
    try:
        link_medico_call_created(
            db,
            llamada_id=llamada_id,
            medico_id=medico_id,
            paciente_nombre=paciente_nombre,
        )
    except Exception:
        logger.exception("Digiturno link en segundo plano falló (llamada %s)", llamada_id)
    finally:
        db.close()


async def run_auditoria_llamar_background(
    user_id: int,
    paciente_nombre: str,
    consultorio_numero: str,
) -> None:
    db = SessionLocal()
    try:
        user = db.query(Usuario).filter(Usuario.id == user_id).first()
        await registrar_auditoria(
            db,
            user,
            "LLAMADOR",
            "LLAMAR_PACIENTE",
            f"Llamó al paciente {paciente_nombre} al consultorio {consultorio_numero}",
        )
        db.commit()
    except Exception:
        logger.exception("Auditoría de llamado en segundo plano falló")
        db.rollback()
    finally:
        db.close()