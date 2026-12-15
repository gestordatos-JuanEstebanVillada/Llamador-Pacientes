"""Fallback de llamadas médicas (equivalente al antiguo CTE `fb`) — sin bloquear el SQL principal."""

from __future__ import annotations

import logging
import threading
import time
from datetime import date
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

_CNCIT_TTL = 600.0
_cncit_lock = threading.Lock()
_cncit_cache: dict[tuple[str, str], tuple[float, set[tuple[str, str]]]] = {}


def _cncit_keys_en_rango(db: Session, fecha_inicio: date, fecha_fin: date) -> set[tuple[str, str]]:
    key = (fecha_inicio.isoformat(), fecha_fin.isoformat())
    now = time.monotonic()
    with _cncit_lock:
        hit = _cncit_cache.get(key)
        if hit and hit[0] > now:
            return hit[1]

    sql = """
    SELECT DISTINCT
        REPLACE(TRIM(c.CITCAR), ' ', '') AS ced_norm,
        TO_CHAR(TRUNC(TO_DATE(TRIM(c.CITFCI), 'DD/MM/RR')), 'YYYY-MM-DD') AS fecha_op
    FROM CNCIT c
    WHERE TRUNC(TO_DATE(TRIM(c.CITFCI), 'DD/MM/RR'))
          BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
    """
    params = {
        "ini": fecha_inicio.strftime("%Y-%m-%d"),
        "fin": fecha_fin.strftime("%Y-%m-%d"),
    }
    out: set[tuple[str, str]] = set()
    try:
        for row in db.execute(text(sql), params).mappings().all():
            ced = str(row.get("ced_norm") or "").strip()
            f = str(row.get("fecha_op") or "").strip()
            if ced and f:
                out.add((ced, f))
    except Exception:
        logger.warning("cncit_keys_en_rango", exc_info=True)
        return out

    with _cncit_lock:
        _cncit_cache[key] = (now + _CNCIT_TTL, out)
    return out


def _sec_between_dt(end: Any, start: Any) -> int | None:
    if end is None or start is None:
        return None
    try:
        return int((end - start).total_seconds())
    except Exception:
        return None


def _merge_fb(db: Session, rows: list[dict[str, Any]], fb_map: dict[int, dict[str, Any]]) -> list[dict[str, Any]]:
    if not fb_map:
        return rows
    med_ids = {int(v["medico_id"]) for v in fb_map.values() if v.get("medico_id")}
    med_nombres: dict[int, str] = {}
    if med_ids:
        ph = ",".join(str(i) for i in med_ids)
        try:
            for m in db.execute(
                text(f"SELECT ID, NOMBRE FROM LLAMADOR_MEDICOS WHERE ID IN ({ph})")
            ).mappings().all():
                med_nombres[int(m["id"])] = str(m["nombre"])
        except Exception:
            pass

    out: list[dict[str, Any]] = []
    for r in rows:
        row = dict(r)
        tid = int(row["turno_id"])
        fb = fb_map.get(tid)
        if fb and row.get("hora_llamado_medico") is None:
            llamada = fb.get("fecha_llamada")
            row["hora_llamado_medico"] = llamada
            if row.get("medico_id") is None and fb.get("medico_id"):
                row["medico_id"] = int(fb["medico_id"])
                row["medico_nombre"] = med_nombres.get(int(fb["medico_id"]))
            row["estado_trazabilidad"] = "ATENDIDO_MEDICO"
            fin_fact = row.get("hora_fin_facturacion") or row.get("hora_facturacion")
            row["demora_facturacion_medico_seg"] = _sec_between_dt(llamada, fin_fact)
            row["tiempo_total_seg"] = _sec_between_dt(llamada, row.get("hora_recepcion"))
            fin_eff = fin_fact or row.get("hora_facturacion")
            if fin_eff and row.get("hora_facturacion"):
                row["tiempo_atencion_facturacion_seg"] = _sec_between_dt(
                    fin_eff, row["hora_facturacion"]
                )
            row["tiempo_total_ciclo_seg"] = row.get("tiempo_total_seg")
        out.append(row)
    return out


def _fb_por_nombre_sql(turno_ids: list[int]) -> str:
    id_list = ",".join(str(i) for i in sorted(set(turno_ids)))
    return f"""
    SELECT turno_id, fecha_llamada, medico_id FROM (
        SELECT
            t2.ID AS turno_id,
            ll2.FECHA_LLAMADA AS fecha_llamada,
            ll2.MEDICO_ID AS medico_id,
            ROW_NUMBER() OVER (PARTITION BY t2.ID ORDER BY ll2.FECHA_LLAMADA ASC) AS rn
        FROM DIGITURNO_TURNOS t2
        INNER JOIN LLAMADOR_LLAMADAS ll2
            ON TRUNC(ll2.FECHA_LLAMADA) = t2.FECHA_OPERACION
            AND ll2.FECHA_LLAMADA >= t2.FECHA_RECEPCION
        WHERE t2.ID IN ({id_list})
          AND t2.LLAMADA_MEDICA_ID IS NULL
          AND UPPER(TRIM(ll2.PACIENTE_NOMBRE)) = UPPER(TRIM(NVL(t2.PACIENTE_NOMBRE, '')))
    )
    WHERE rn = 1
    """


def aplicar_fallback_llamadas_medicas(
    db: Session,
    rows: list[dict[str, Any]],
    *,
    fecha_inicio: date,
    fecha_fin: date,
    sede_id: int | None,
    resolver_cncit: bool = False,
) -> list[dict[str, Any]]:
    if not rows:
        return rows

    pendientes_ids = [int(r["turno_id"]) for r in rows if r.get("hora_llamado_medico") is None]
    if not pendientes_ids:
        return rows

    fb_map: dict[int, dict[str, Any]] = {}
    try:
        for hit in db.execute(text(_fb_por_nombre_sql(pendientes_ids))).mappings().all():
            fb_map[int(hit["turno_id"])] = dict(hit)
    except Exception:
        logger.warning("fb_por_nombre", exc_info=True)

    rows = _merge_fb(db, rows, fb_map)

    if not resolver_cncit:
        return rows

    restantes = [int(r["turno_id"]) for r in rows if r.get("hora_llamado_medico") is None]
    if not restantes:
        return rows

    cncit_keys = _cncit_keys_en_rango(db, fecha_inicio, fecha_fin)
    if not cncit_keys:
        return rows

    id_list = ",".join(str(i) for i in sorted(set(restantes)))
    sql = f"""
    SELECT
        t2.ID AS turno_id,
        ll2.FECHA_LLAMADA AS fecha_llamada,
        ll2.MEDICO_ID AS medico_id,
        t2.PACIENTE_CEDULA AS cedula,
        t2.FECHA_OPERACION AS fecha_operacion
    FROM DIGITURNO_TURNOS t2
    INNER JOIN LLAMADOR_LLAMADAS ll2
        ON TRUNC(ll2.FECHA_LLAMADA) = t2.FECHA_OPERACION
        AND ll2.FECHA_LLAMADA >= t2.FECHA_RECEPCION
    WHERE t2.ID IN ({id_list})
      AND t2.LLAMADA_MEDICA_ID IS NULL
    ORDER BY t2.ID, ll2.FECHA_LLAMADA ASC
    """
    fb_cncit: dict[int, dict[str, Any]] = {}
    try:
        for cand in db.execute(text(sql)).mappings().all():
            tid = int(cand["turno_id"])
            if tid in fb_cncit:
                continue
            ced = str(cand.get("cedula") or "").replace(" ", "").strip()
            f_op = cand.get("fecha_operacion")
            f_key = f_op.strftime("%Y-%m-%d") if hasattr(f_op, "strftime") else str(f_op)[:10]
            if ced and (ced, f_key) in cncit_keys:
                fb_cncit[tid] = dict(cand)
    except Exception:
        logger.warning("fb_cncit", exc_info=True)
        return rows

    return _merge_fb(db, rows, fb_cncit)