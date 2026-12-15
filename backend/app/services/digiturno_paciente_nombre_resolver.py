"""Resolución batch de nombres de paciente en Oracle (ABPAC / CNCIT) — solo lectura."""

from __future__ import annotations

import logging
import re
import unicodedata
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.services.digiturno_paciente_service import _clean_cedula, consultar_paciente_por_cedula

logger = logging.getLogger(__name__)

_BATCH_SIZE = 500
_CEDULA_DIGITS_RE = re.compile(r"^\d{5,20}$")

_NOMBRE_COMPLETO_EXPR = """
TRIM(REGEXP_REPLACE(
    COALESCE(p.pacnom, '') || ' ' ||
    COALESCE(p.pacno2, '') || ' ' ||
    COALESCE(p.pacap1, '') || ' ' ||
    COALESCE(p.pacap2, ''),
    '[[:space:]]+', ' '
))
"""


def cedula_valida_para_oracle(cedula: str | None) -> bool:
    limpia = _clean_cedula(cedula or "")
    return bool(limpia and _CEDULA_DIGITS_RE.match(limpia))


def normalizar_texto_busqueda(valor: str | None) -> str:
    raw = str(valor or "")
    nfkd = unicodedata.normalize("NFD", raw)
    sin_tildes = "".join(ch for ch in nfkd if unicodedata.category(ch) != "Mn")
    return sin_tildes.lower().strip()


def resolver_nombre_paciente_oracle(db: Session, cedula: str) -> str | None:
    limpia = _clean_cedula(cedula)
    if not cedula_valida_para_oracle(limpia):
        return None
    mapping = resolver_nombres_pacientes_oracle(db, [cedula])
    return mapping.get(limpia)


def resolver_nombres_pacientes_oracle(
    db: Session,
    cedulas: list[str],
    *,
    omitir_fallback_individual: bool = False,
) -> dict[str, str]:
    """Devuelve { cedula_limpia: NOMBRE COMPLETO } desde ABPAC (y CNCIT del día como respaldo)."""
    unicas: dict[str, str] = {}
    for raw in cedulas:
        limpia = _clean_cedula(raw or "")
        if cedula_valida_para_oracle(limpia):
            unicas[limpia] = limpia
    if not unicas:
        return {}

    resultado: dict[str, str] = {}
    try:
        lista = list(unicas.keys())
        for offset in range(0, len(lista), _BATCH_SIZE):
            chunk = lista[offset : offset + _BATCH_SIZE]
            resultado.update(_consultar_abpac_batch(db, chunk))
        if not omitir_fallback_individual:
            faltantes = [c for c in lista if c not in resultado]
            for ced in faltantes[:40]:
                try:
                    consulta = consultar_paciente_por_cedula(db, ced)
                    nom = (consulta.get("paciente_nombre") or consulta.get("nombre_completo") or "").strip()
                    if nom:
                        resultado[ced] = nom
                except Exception:
                    continue
    except Exception:
        logger.exception("resolver_nombres_pacientes_oracle")
        return resultado
    return resultado


def _consultar_abpac_batch(db: Session, cedulas_limpias: list[str]) -> dict[str, str]:
    if not cedulas_limpias:
        return {}
    binds: dict[str, Any] = {}
    condiciones: list[str] = []
    for idx, ced in enumerate(cedulas_limpias):
        key = f"c{idx}"
        binds[key] = ced
        condiciones.append(f"REPLACE(TRIM(p.pacide), ' ', '') = :{key}")
    sql = f"""
    SELECT
        REPLACE(TRIM(p.pacide), ' ', '') AS cedula_limpia,
        {_NOMBRE_COMPLETO_EXPR} AS nombre_paciente
    FROM abpac p
    WHERE {" OR ".join(condiciones)}
    """
    out: dict[str, str] = {}
    rows = db.execute(text(sql), binds).mappings().all()
    for row in rows:
        ced = (row.get("cedula_limpia") or "").strip()
        nombre = (row.get("nombre_paciente") or "").strip()
        if ced and nombre:
            out[ced] = nombre
    return out


def persistir_nombres_en_turnos(
    db: Session,
    *,
    turno_ids_por_cedula: list[tuple[int, str]],
    nombres: dict[str, str],
) -> int:
    """Actualiza PACIENTE_NOMBRE en DIGITURNO_TURNOS (BD interna Llamador)."""
    if not nombres or not turno_ids_por_cedula:
        return 0
    from app.models.entities import DigiturnoTurno

    actualizados = 0
    for turno_id, cedula_raw in turno_ids_por_cedula:
        limpia = _clean_cedula(cedula_raw)
        nombre = nombres.get(limpia)
        if not nombre:
            continue
        updated = (
            db.query(DigiturnoTurno)
            .filter(
                DigiturnoTurno.id == turno_id,
                (DigiturnoTurno.paciente_nombre.is_(None))
                | (DigiturnoTurno.paciente_nombre == ""),
            )
            .update({DigiturnoTurno.paciente_nombre: nombre}, synchronize_session=False)
        )
        actualizados += int(updated or 0)
    if actualizados:
        try:
            db.commit()
        except Exception:
            logger.warning("persistir_nombres_en_turnos commit", exc_info=True)
            try:
                db.rollback()
            except Exception:
                pass
            return 0
    return actualizados


def sincronizar_nombres_faltantes_en_rango(
    db: Session,
    *,
    fecha_inicio,
    fecha_fin,
    sede_id: int | None,
    limite: int = 800,
) -> int:
    """Completa nombres vacíos en turnos del rango antes de listar trazabilidad."""
    params: dict[str, Any] = {
        "ini": fecha_inicio.strftime("%Y-%m-%d"),
        "fin": fecha_fin.strftime("%Y-%m-%d"),
        "sede_id": sede_id,
        "lim": limite,
    }
    sql = """
    SELECT t.ID AS turno_id, t.PACIENTE_CEDULA AS cedula
    FROM DIGITURNO_TURNOS t
    WHERE t.FECHA_OPERACION BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
      AND (:sede_id IS NULL OR t.SEDE_ID = :sede_id)
      AND (t.PACIENTE_NOMBRE IS NULL OR TRIM(t.PACIENTE_NOMBRE) = '')
      AND t.PACIENTE_CEDULA IS NOT NULL
      AND ROWNUM <= :lim
    """
    try:
        rows = db.execute(text(sql), params).mappings().all()
        if not rows:
            return 0
        pares = [(int(r["turno_id"]), str(r["cedula"])) for r in rows]
        cedulas = [c for _, c in pares]
        nombres = resolver_nombres_pacientes_oracle(db, cedulas)
        return persistir_nombres_en_turnos(db, turno_ids_por_cedula=pares, nombres=nombres)
    except Exception:
        logger.exception("sincronizar_nombres_faltantes_en_rango")
        try:
            db.rollback()
        except Exception:
            pass
        return 0