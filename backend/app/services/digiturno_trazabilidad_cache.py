"""Caché en memoria (TTL 30s) del dataset base de trazabilidad por período."""

from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass
from datetime import date
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.services.digiturno_trazabilidad_service import (
    _BASE_CTE,
    _enriquecer_nombres_filas,
    _paciente_row_from_db,
    _params,
)
from app.services.digiturno_trazabilidad_times import normalizar_trace_filas
from app.services.siide_service import fetch_idemed_by_usernames

logger = logging.getLogger(__name__)

_TTL_SECONDS = 30.0
_lock = threading.Lock()
_cache: dict[tuple[str, str, int | None], "_CacheEntry"] = {}


@dataclass
class _CacheEntry:
    expires_at: float
    raw_rows: list[dict[str, Any]]
    pacientes: list[dict[str, Any]]


def _cache_key(fecha_inicio: date, fecha_fin: date, sede_id: int | None) -> tuple[str, str, int | None]:
    return (fecha_inicio.isoformat(), fecha_fin.isoformat(), sede_id)


def invalidate_trazabilidad_cache(
    fecha_inicio: date | None = None,
    fecha_fin: date | None = None,
    sede_id: int | None = None,
) -> None:
    with _lock:
        if fecha_inicio is None:
            _cache.clear()
            return
        key = _cache_key(fecha_inicio, fecha_fin or fecha_inicio, sede_id)
        _cache.pop(key, None)


_TRACE_DATA_SQL = f"""
{_BASE_CTE}
SELECT
    turno_id, ficha, paciente_nombre, cedula, sede_id, sede_nombre, sala_id,
    fecha_operacion,
    sala_nombre, letra, eps_nombre, prioridad_nombre,
    ventanilla_numero, recepcionista_usuario, facturador_usuario, facturador_rol,
    turno_estado,
    consultorio_numero,
    hora_recepcion, hora_facturacion, hora_inicio_facturacion,
    hora_fin_facturacion, hora_fin_atencion, hora_fin_atencion_turno,
    ts_llamado_turno_bogota, llamada_medica_id, ts_llamado_llamada_utc, ts_fin_llamada_utc,
    hora_llamado_medico,
    demora_recepcion_facturacion_seg, tiempo_atencion_facturacion_seg,
    demora_facturacion_medico_seg, tiempo_total_seg, tiempo_total_ciclo_seg,
    medico_id, medico_nombre, estado_trazabilidad
FROM trace
ORDER BY hora_recepcion DESC NULLS LAST, turno_id DESC
"""


def _rows_to_pacientes_api(db: Session, raw_rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not raw_rows:
        return []
    try:
        enriched = _enriquecer_nombres_filas(db, raw_rows)
    except Exception:
        logger.warning("cache enrich nombres", exc_info=True)
        try:
            db.rollback()
        except Exception:
            pass
        enriched = raw_rows

    usernames: set[str] = set()
    for r in enriched:
        for key in ("recepcionista_usuario", "facturador_usuario"):
            u = r.get(key)
            if u and str(u).strip():
                usernames.add(str(u).strip())

    try:
        idemed_map = fetch_idemed_by_usernames(db, list(usernames)) if usernames else {}
    except Exception:
        logger.warning("cache fetch_idemed", exc_info=True)
        idemed_map = {}

    out: list[dict[str, Any]] = []
    for r in enriched:
        try:
            out.append(_paciente_row_from_db(r, idemed_map))
        except Exception:
            logger.warning("cache paciente_row", exc_info=True)
    return out


def obtener_trazabilidad_base(
    db: Session,
    *,
    fecha_inicio: date,
    fecha_fin: date,
    sede_id: int | None,
    force_refresh: bool = False,
) -> _CacheEntry:
    key = _cache_key(fecha_inicio, fecha_fin, sede_id)
    now = time.monotonic()

    if not force_refresh:
        with _lock:
            hit = _cache.get(key)
            if hit and hit.expires_at > now:
                return hit

    params = _params(fecha_inicio, fecha_fin, sede_id)
    t0 = time.monotonic()
    try:
        rows = db.execute(text(_TRACE_DATA_SQL), params).mappings().all()
        raw_rows = normalizar_trace_filas([dict(r) for r in rows])
    except Exception:
        logger.exception("obtener_trazabilidad_base SQL")
        raise

    pacientes = _rows_to_pacientes_api(db, raw_rows)
    entry = _CacheEntry(
        expires_at=now + _TTL_SECONDS,
        raw_rows=raw_rows,
        pacientes=pacientes,
    )
    with _lock:
        _cache[key] = entry
    logger.info(
        "trazabilidad cache loaded key=%s rows=%s ms=%.0f",
        key,
        len(raw_rows),
        (time.monotonic() - t0) * 1000,
    )
    return entry