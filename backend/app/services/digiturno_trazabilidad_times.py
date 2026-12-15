"""Normalización America/Bogota y duraciones coherentes para trazabilidad."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from app.utils.timezone import ensure_bogota_naive, sec_between_nonneg, utc_naive_to_bogota


def to_bogota(
    dt: datetime | None,
    *,
    from_llamador_llamada_utc: bool = False,
) -> datetime | None:
    """Unifica hitos: Digiturno naive Colombia o LLAMADOR_LLAMADAS naive UTC."""
    if dt is None:
        return None
    if from_llamador_llamada_utc:
        return utc_naive_to_bogota(dt).replace(tzinfo=None)
    return ensure_bogota_naive(dt)


def _hora_llamado_medico_real(row: dict[str, Any]) -> datetime | None:
    """Solo turno (link /medico/call) o llamada médica vinculada — nunca citas CNCIT ni heurísticas fb."""
    ts_turno = row.get("ts_llamado_turno_bogota")
    if ts_turno is not None:
        return to_bogota(ts_turno)
    llamada_id = row.get("llamada_medica_id")
    ts_ll = row.get("ts_llamado_llamada_utc")
    if llamada_id is not None and ts_ll is not None:
        return to_bogota(ts_ll, from_llamador_llamada_utc=True)
    return None


def _hora_fin_atencion(row: dict[str, Any], hora_med: datetime | None) -> datetime | None:
    fin_t = to_bogota(row.get("hora_fin_atencion_turno"))
    if fin_t is not None:
        return fin_t
    fin_sql = to_bogota(row.get("hora_fin_atencion"))
    if fin_sql is not None:
        return fin_sql
    if row.get("llamada_medica_id") and row.get("ts_fin_llamada_utc"):
        return to_bogota(row["ts_fin_llamada_utc"], from_llamador_llamada_utc=True)
    return None


def normalizar_trace_fila(row: dict[str, Any]) -> dict[str, Any]:
    r = dict(row)

    rec = to_bogota(r.get("hora_recepcion"))
    fac = to_bogota(r.get("hora_facturacion"))
    fin_fact = to_bogota(r.get("hora_fin_facturacion"))
    fin_fact_eff = fin_fact or fac
    ini_fact = to_bogota(r.get("hora_inicio_facturacion"))
    med = _hora_llamado_medico_real(r)
    fin_at = _hora_fin_atencion(r, med)

    r["hora_recepcion"] = rec
    r["hora_facturacion"] = fac
    r["hora_inicio_facturacion"] = ini_fact
    r["hora_fin_facturacion"] = fin_fact
    r["hora_llamado_medico"] = med
    r["hora_fin_atencion"] = fin_at

    r["demora_recepcion_facturacion_seg"] = sec_between_nonneg(fac, rec)
    r["demora_facturacion_medico_seg"] = sec_between_nonneg(med, fin_fact_eff)

    if fin_fact_eff is not None and fac is not None:
        r["tiempo_atencion_facturacion_seg"] = sec_between_nonneg(fin_fact_eff, fac)
    elif fin_fact_eff is not None and rec is not None:
        r["tiempo_atencion_facturacion_seg"] = sec_between_nonneg(fin_fact_eff, rec)
    else:
        r["tiempo_atencion_facturacion_seg"] = None

    # Tiempo total del recorrido operativo: solo recepción → llamado médico (sin cierre/consulta).
    total_seg = sec_between_nonneg(med, rec)
    r["tiempo_total_seg"] = total_seg
    r["tiempo_total_ciclo_seg"] = total_seg
    r["estado_trazabilidad"] = "ATENDIDO_MEDICO" if med is not None else "PENDIENTE_MEDICO"

    for k in (
        "ts_llamado_turno_bogota",
        "ts_llamado_llamada_utc",
        "ts_fin_llamada_utc",
        "llamada_medica_id",
        "hora_fin_atencion_turno",
        "fin_fact_eff",
    ):
        r.pop(k, None)
    return r


def normalizar_trace_filas(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [normalizar_trace_fila(r) for r in rows]